//! What is the iPhone's own (design/mobile.md): the folder the app shares with its extensions,
//! Apple's sign-in window, the links iOS opens in the app, and the phone's light tap.

use std::cell::RefCell;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use block2::RcBlock;
use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, Imp, NSObject, Sel};
use objc2::{class, define_class, msg_send, sel, AllocAnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_authentication_services::{ASWebAuthenticationSession, ASWebAuthenticationSessionCallback};
use objc2_foundation::{NSError, NSFileManager, NSString, NSURL};
use tauri::Emitter;

/// The App Group, as in the app's and its extensions' entitlements.
const GROUP: &str = "group.app.scrawlnotes";

/// The App Group's folder: the widgets, the share sheet and the notifications are programs of their
/// own and read only what is in it. Never another folder instead: notes written there would be lost to them.
pub fn home(_app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let url = NSFileManager::defaultManager().containerURLForSecurityApplicationGroupIdentifier(&NSString::from_str(GROUP));
    let path = url.and_then(|url| url.path()).ok_or("The app has no App Group")?;
    Ok(PathBuf::from(path.to_string()))
}

define_class!(
    /// Tells Apple's sign-in window which window it opens over.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[ivars = Retained<AnyObject>]
    struct Over;

    impl Over {
        #[unsafe(method_id(presentationAnchorForWebAuthenticationSession:))]
        fn anchor(&self, _session: &ASWebAuthenticationSession) -> Retained<AnyObject> {
            self.ivars().clone()
        }
    }
);

thread_local! {
    /// The sign-in on the screen; iOS does not keep it, nor the object that tells its window.
    static OPEN: RefCell<Option<(Retained<ASWebAuthenticationSession>, Retained<Over>)>> = const { RefCell::new(None) };
}

/// Opens a provider's sign-in page in Apple's window over the app, and returns the address it came
/// back to, at the app's own `scheme`. Closed by the person, it fails with "cancelled".
#[tauri::command]
pub async fn sign_in(window: tauri::WebviewWindow, url: String, scheme: String) -> Result<String, String> {
    if !url.starts_with("https://") {
        return Err("Only a web page can be signed in at".into());
    }
    let (tell, mut told) = tauri::async_runtime::channel::<Result<String, String>>(1);
    window
        .with_webview(move |webview| {
            if let Err(error) = open(webview.inner().cast(), &url, &scheme, tell.clone()) {
                let _ = tell.try_send(Err(error));
            }
        })
        .map_err(|e| e.to_string())?;
    told.recv().await.unwrap_or_else(|| Err("The sign-in window closed".into()))
}

fn open(view: *mut AnyObject, url: &str, scheme: &str, tell: tauri::async_runtime::Sender<Result<String, String>>) -> Result<(), String> {
    let main = MainThreadMarker::new().ok_or("Not on the main thread")?;
    let url = NSURL::URLWithString(&NSString::from_str(url)).ok_or("Not an address")?;
    // SAFETY: `view` is the app's web view, alive while this runs on the main thread.
    let window: Option<Retained<AnyObject>> = unsafe { msg_send![view, window] };
    let over = Over::alloc(main).set_ivars(window.ok_or("The app has no window")?);
    let over: Retained<Over> = unsafe { msg_send![super(over), init] };
    let done = RcBlock::new(move |back: *mut NSURL, error: *mut NSError| {
        // SAFETY: Apple gives one of the two, alive for the call.
        let back = unsafe { back.as_ref() }.and_then(|url| url.absoluteString());
        let outcome = match (back, unsafe { error.as_ref() }) {
            (Some(back), _) => Ok(back.to_string()),
            // ASWebAuthenticationSessionErrorCodeCanceledLogin: the person closed it, or said no to opening it.
            (None, Some(error)) if error.code() == 1 => Err("cancelled".into()),
            (None, Some(error)) => Err(error.localizedDescription().to_string()),
            (None, None) => Err("The sign-in window closed".into()),
        };
        let _ = tell.try_send(outcome);
    });
    // SAFETY: made, given its window and started on the main thread, and kept in OPEN while it is open.
    let started = unsafe {
        let callback = ASWebAuthenticationSessionCallback::callbackWithCustomScheme(&NSString::from_str(scheme));
        let session = ASWebAuthenticationSession::initWithURL_callback_completionHandler(ASWebAuthenticationSession::alloc(), &url, &callback, RcBlock::as_ptr(&done));
        let _: () = msg_send![&session, setPresentationContextProvider: &*over];
        let started = session.start();
        OPEN.with(|open| *open.borrow_mut() = Some((session, over)));
        started
    };
    if started { Ok(()) } else { Err("The sign-in window could not open".into()) }
}

/// Links iOS opened the app with, kept until the page asks: the one that starts the app comes before the page does.
static LINKS: Mutex<Vec<String>> = Mutex::new(Vec::new());

pub fn opened(app: &tauri::AppHandle, urls: &[tauri::Url]) {
    LINKS.lock().unwrap().extend(urls.iter().map(|url| url.to_string()));
    let _ = app.emit("links-opened", ());
}

/// The links not opened yet, once: the page opens what is Scrawl's own (links.ts).
#[tauri::command]
pub fn links_take() -> Vec<String> {
    std::mem::take(&mut *LINKS.lock().unwrap())
}

type Connect = unsafe extern "C-unwind" fn(&AnyObject, Sel, &AnyObject, &AnyObject, &AnyObject);
static CONNECT: OnceLock<Connect> = OnceLock::new();

/// Keeps the link that starts the app, which the window library drops: iOS gives it only as the
/// app's screen connects. Called once the app is built and before it runs.
/// shortcut: tao 0.38 (Tauri 2.13) reports it as `Opened` itself; remove this with that update, or links open twice.
pub fn keep_starting_link() {
    let connects = sel!(scene:willConnectToSession:options:);
    let Some(method) = AnyClass::get(c"TaoSceneDelegate").and_then(|class| class.instance_method(connects)) else { return };
    // SAFETY: the method has this signature (UISceneDelegate), and what takes its place calls it.
    unsafe {
        let _ = CONNECT.set(std::mem::transmute::<Imp, Connect>(method.implementation()));
        method.set_implementation(std::mem::transmute::<Connect, Imp>(connecting));
    }
}

unsafe extern "C-unwind" fn connecting(this: &AnyObject, cmd: Sel, scene: &AnyObject, session: &AnyObject, options: &AnyObject) {
    // SAFETY: `options` is a UISceneConnectionOptions, whose sets are nil without a link.
    unsafe {
        let contexts: Option<Retained<AnyObject>> = msg_send![options, URLContexts];
        let activities: Option<Retained<AnyObject>> = msg_send![options, userActivities];
        let context: Option<Retained<AnyObject>> = contexts.and_then(|set| msg_send![&set, anyObject]);
        let activity: Option<Retained<AnyObject>> = activities.and_then(|set| msg_send![&set, anyObject]);
        let url: Option<Retained<NSURL>> = match (context, activity) {
            (Some(context), _) => msg_send![&context, URL],
            (None, Some(activity)) => msg_send![&activity, webpageURL],
            (None, None) => None,
        };
        if let Some(link) = url.and_then(|url| url.absoluteString()) {
            LINKS.lock().unwrap().push(link.to_string());
        }
        if let Some(connect) = CONNECT.get() {
            connect(this, cmd, scene, session, options);
        }
    }
}

/// A light tap of the phone (motion.ts says when).
#[tauri::command]
pub fn haptic(app: tauri::AppHandle) {
    let _ = app.run_on_main_thread(|| {
        // SAFETY: UIKit's own class, used on the main thread; 0 is UIImpactFeedbackStyleLight.
        unsafe {
            let tap: Allocated<AnyObject> = msg_send![class!(UIImpactFeedbackGenerator), alloc];
            let tap: Retained<AnyObject> = msg_send![tap, initWithStyle: 0isize];
            let _: () = msg_send![&tap, impactOccurred];
        }
    });
}
