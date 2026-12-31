//! What is the iPhone's own (design/mobile.md): the folder the app shares with its extensions, and
//! Apple's sign-in window.

use std::cell::RefCell;
use std::path::PathBuf;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject};
use objc2::{define_class, msg_send, AllocAnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
use objc2_authentication_services::{ASWebAuthenticationSession, ASWebAuthenticationSessionCallback};
use objc2_foundation::{NSError, NSFileManager, NSString, NSURL};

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
