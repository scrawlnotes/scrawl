# Mobil uygulama: iOS, sonra Android (taslak)

Durum: 10 Aralık 2026 taslak; 12 Aralık'ta 11'deki 1, 2, 3, 4 ve 15, 29 Aralık'ta 16, 17 ve 18 onaylandı. 1. dilim sürüyor: iskelet iPhone simülatöründe açılıyor (10).

Sohbette kullanıcının verdikleri (10 Aralık):

- Native uygulama, Apple'ın ana ekrandaki web uygulamasına (PWA) koyduğu sınırlar için yapılır. Kullanıcının örnekleri: arama sürerken ekran kapanınca mikrofon kapanmasın, bildirimde Cevapla olsun, arama ekranında hoparlör seçilebilsin; "daha çok var".
- Apple geliştirici hesabı var.
- Önce iOS, Android sonra.
- Bildirimler için aktarıcı ayrı bir Cloudflare Worker'dır; içerik şifreli gider, aktarıcı hiçbir şey saklamaz (4.2). Aktarıcının kendisi ve tasarımı benim önerimdi; kullanıcı "worker olarak olsun" dedi.

Bunların dışındaki her şey benim önerimdir ve onay bekler (11 ve 12). PLAN 29. aşama satırı ve 7. bölümdeki iki madde ("Native iOS'ta bildirim", "Arama ve toplantı") bu belgeyle değişir (13).

## 1. Kapsam

### 1.1 Ne için

PWA bugün telefonda çalışıyor; native uygulama yeni ekran getirmez, iPhone'un web'e kapattığı şeyleri açar:

- **Arama:** ekran kilitlenince ya da uygulamadan çıkınca mikrofon kesilmez; uygulama kapalıyken gelen arama telefon gibi çalar; hoparlör, ahize, AirPods seçilir (3).
- **Bildirim:** mesaj bildiriminde Reply ve Mark as read (4).
- **Dışarıdan giriş:** iPhone'un paylaşma menüsünde Scrawl; Siri, Kısayollar ve Action button ile görev ya da not (5).
- **Uygulama kapalıyken:** ana ekran ve kilit ekranı widget'ı, iPhone aramasında (Spotlight) Scrawl'ın notları (6).
- **Uygulamanın içi:** klavyenin üstündeki ^ v ✓ çubuğu kalkar, saat şeridi beyaz kalmaz, linkler Safari'de değil uygulamada açılır, kaydırınca titreşim (2).

### 1.2 Ne değişmez

- Ekranlar telefon düzeninin (PLAN 4.9) aynısıdır; web paketi uygulamanın içinde çalışır. Tek istisna arama ekranıdır (3.2).
- Web uygulaması ve PWA kalır; native kurmayan bugünkü gibi kullanır.
- Masaüstü uygulaması bu işten etkilenmez; aynı Tauri projesine iOS eklenir (2.1).

## 2. Temel

### 2.1 Tauri iOS, aynı proje

Uygulamanın kendisi Tauri'yle yapılan, App Store'dan inen native bir iOS uygulamasıdır; ekranları içindeki WebView'de çalışan web paketidir. Bu belgede "native ekran" ve "native taraf", bu uygulamanın içine Swift ile yazılan parçalardır (arama ekranı, CallKit, bildirim, widget, paylaşma).

PLAN 5.1 "Capacitor veya Tauri mobile" diyor; 12 Ekim'de sohbette Tauri iOS konuşulmuştu. Önerim Tauri (11'de karar): masaüstünün dosya katmanı (`fs_*`) ve Keychain'i zaten Tauri'de; Capacitor'da bunlar yeniden yazılır. iOS, masaüstünün projesine (`apps/desktop/src-tauri`) eklenir; `lib.rs` zaten `mobile_entry_point` ile başlıyor.

- Masaüstüne özgü parçalar (tepsi, açılışta başlama, güncelleyici, tek pencere, klasör izleme) `#[cfg(desktop)]` altına girer. iOS'a özgü olanlar yeni bir `mobile.rs`'te.
- iOS ayarları `tauri.ios.conf.json`'da: bundle id `app.scrawlnotes`, en düşük iOS 17.4 (2.6'daki giriş ve etkileşimli widget bunu ister).
- Swift tarafı yerel bir Tauri eklentisidir (`plugins/scrawl-ios`): CallKit, push numarası, paylaşılanlar, widget, Spotlight, titreşim. Web paketi onu `invoke` ile çağırır.
- Xcode projesi `gen/apple`'dadır ve depoya girer; ayarları `project.yml`'de (XcodeGen). Ek hedefler oradan eklenir: bildirim servisi (Notification Service Extension), paylaşma (Share Extension), widget'lar ve Siri (WidgetKit + App Intents). Hepsi aynı App Group'u (`group.app.scrawlnotes`) ve aynı Keychain grubunu paylaşır.
- Web tarafında `isTauri` (gerçek klasör, Keychain), `isIosApp` ve `isDesktop` (tepsi, güncelleyici, açılışta başlama, klasör seçme) ayrıdır (`storage.ts`).
- iOS 27 SDK'sı `UIApplicationSceneManifest` ister; `project.yml`'de var.

### 2.2 Dosyalar gerçek bir klasörde

- Space'ler masaüstündeki gibi gerçek klasörlerdir, App Group'un içinde: `Spaces/<ad>/`; ayar dosyası `settings.json` yanlarındadır. Web paketi bugünkü `TauriFs`'i ve `fs_*` komutlarını kullanır; telefondaki web'in OPFS'i native'de yoktur.
- Neden şart: widget, paylaşma, bildirimde cevap ve Siri, WebView'den ayrı küçük programlardır; tarayıcı depolamasını okuyamazlar, App Group'taki dosyaları okurlar.
- iOS uygulamanın klasörünü güncellemede ya da geri yüklemede başka yere taşıyabilir. Bu yüzden ayarlarda tam yol değil `Spaces/` içindeki yer durur, tam yol her açılışta bulunur; kişisel space'in sync kaydı da yola bağlı değildir.
- PWA'daki veri native'e taşınamaz: Safari'nin deposuna başka uygulama erişemez. Sync'li space'ler bağlanınca iner. Sync'siz kişisel space için 11'de karar var.

### 2.3 Oturum Keychain'de

Sunucu, OneDrive, Google ve Outlook anahtarları bugün masaüstünde `keyring` ile işletim sisteminde, web'de `localStorage`'da. iOS'ta Keychain'de durur, paylaşılan Keychain grubunda: bildirimde Reply ve CallKit, WebView açılmadan sunucuya bu anahtarla gider.

### 2.4 Linkler uygulamada açılır

- `app.scrawlwork.com/.well-known/apple-app-site-association` (düz dosya; Worker'a kod eklenmez) ve uygulamada `applinks:app.scrawlwork.com`; eski linkler için `app.scrawlnotes.com` da, o alan adı bitene kadar.
- Uygulamada açılanlar: toplantı linki (`/meet#…`), bildirim ve toplantı sayfasındaki Open in Scrawl (`/?chat=…`), sunucunun Join sayfasındaki Open düğmesi (`/?join=…`). Tarayıcıdaki girişin dönüşü (`/onedrive`, `/?code=…`) açılmaz: Safari'de başlayan giriş Safari'de biter.
- Davet linki ekibin kendi alan adındadır (`<sunucu>/join/<kod>`); orası bizim değil. Join sayfası tarayıcıda açılır, sayfadaki Open düğmesi uygulamayı açar (bugünkü gibi).
- Linki kabuk alır (`RunEvent::Opened`) ve sayfa isteyene kadar tutar; `links.ts` ne açtığını okur. Scrawl'ın içindeki böyle bir link de Safari'ye gitmez. Aramadayken dokunulan toplantı linki aramayı kesmez, önce ayrılmak gerektiğini söyler. Misafir sayfasında uygulamaya dönmek için Go to Scrawl vardır.

### 2.5 Ekranın ayrıntıları

- Klavyenin üstündeki ^ v ✓ çubuğu kalkar (WKWebView'in `inputAccessoryView`'i).
- Saat şeridinin rengini uygulama verir; iOS 26'daki beyaz kalma (WebKit 301994) native'de olmaz.
- Hafif titreşim: basılı tutunca (menü açılırken, satır kalkarken), taşınan bırakılınca, görev satırı kaydırılıp tamamlama yerini geçince, görev tamamlanınca. Tek yer `haptic()` (`motion.ts`).
- Keys açılırken Face ID (11'de karar).

### 2.6 OneDrive, Google ve Outlook'a giriş

Masaüstü tarayıcıyı açıp `localhost`'ta dönüşü bekliyor (`oauth_listen`); Google bu dönüşü iPhone uygulamalarında kapattı. iPhone'da sağlayıcının sayfası Apple'ın giriş penceresinde (`ASWebAuthenticationSession`) açılır ve uygulamanın kendi adresine döner:

- Microsoft (OneDrive ve Outlook): `msauth.app.scrawlnotes://auth`. Azure'daki kayda iOS dönüş adresi olarak eklenir.
- Google: iOS türünde ayrı bir kayıt; dönüş adresi kaydın ters çevrilmiş kimliğidir, secret'ı yoktur.

Anahtarı masaüstündeki gibi kabuk alır ve Keychain'e koyar. Worker kullanılmaz, alan adı dosyası girişler için gerekmez. Pencereyi kapatmak hata sayılmaz.

### 2.7 Arayüzün güncellenmesi

Masaüstü web paketini içinde taşıyor (`frontendDist: ../../web/dist`). iOS'ta da öyle olursa her web yayını App Store'dan geçer; web günde birkaç kez yayınlanıyor.

Apple'ın kuralı (12 Aralık'ta okundu, 14'te kaynaklar):

- Geliştirici sözleşmesi 3.3.1(B): yorumlanan kod (JavaScript) indirilebilir, yeter ki uygulamanın ana amacını değiştirmesin, imzayı ve sandbox'ı aşmasın, başka uygulamalara mağaza açmasın.
- App Review 2.5.2: uygulama kendi paketiyle yetinir; özellik ya da işlev ekleyen veya değiştiren kodu indirip çalıştıramaz.
- Yani indirilen paketle düzeltme gri bölgede; yeni özellik getirmek kuralın açık metnine aykırı. Web'in yayınları çoğunlukla yeni özellik taşıyor.

Karar (12 Aralık, kullanıcı): her şey App Store'dan.

- Web paketi uygulamanın içindedir; `ios-v*` etiketi TestFlight'a yükler, App Store'a gönderilir. İnceleme ortalama 24 saat; iPhone uygulaması web'in birkaç gün gerisinde kalabilir.
- Sunucu `SYNC_LEVEL`'ı yükseltmeden önce iOS sürümü yayında olmalı. Eski kalan uygulama sync yerine "Update from the App Store" der.
- İmzalı paketi web'den indirmek (2.5.2'ye aykırı) seçilmedi.

### 2.8 Hesap silme

Apple, uygulamada hesap açılabiliyorsa uygulamanın içinde silinebilmesini de istiyor (App Review 5.1.1(v)). Davetle sunucuya katılmak uygulamada hesap açmaktır.

Apple'ın kuralı (12 Aralık'ta okundu, "Offering account deletion in your app"):

- Hesabın kaydı ve ona bağlı kişisel veri silinir; yalnız devre dışı bırakmak yetmez.
- Başkalarıyla paylaşılan içerik (yazı, fotoğraf) da silinecekler arasında sayılıyor; yasa gereği tutulan bir şey varsa kişiye söylenir.
- Silme uygulamanın içinde başlar, hesap ayarlarında kolay bulunur; onay adımı olabilir, zorlaştırılamaz. Hemen olmak zorunda değil; sürecekse ne kadar süreceği söylenir.
- Sunucusu müşterinin olan (kendi kurulan) hesaplar için ayrı bir şey yazmıyor.

Owner ya da Admin birini sunucudan çıkarınca (`DELETE /api/v1/accounts/:id`) hesap silinmez: devre dışı kalır, paylaşılan space'lerden çıkar, cihazları kapanır; e-posta, ad, şifre ve kişisel space kalır (davetle dönebilsin diye). Bu olduğu gibi kalır.

Kendi hesabını silmek (12 Aralık, kullanıcının kararı: mesajlar silinir):

- Yeri sunucunun sayfası (Settings › Spaces › sunucu): bilgisayarda Sign out'un altında **Delete account…**, telefonda **Delete Account**. Space silmedeki gibi hesabın e-postası yazılınca çalışır.
- `DELETE /api/v1/me`: e-posta, ad, şifre ve resim gider; satırda yalnız kimliği kalır (ekibin dosyaları ve geçmişi onu anıyor), adı "Deleted account". Cihazları ve ajanlarının anahtarları biter, ajanlarının webhook'ları silinir, bütün space'lerden çıkar.
- Chat'te yazdığı her mesajın (ajanlarınınki de) metni ve dosyaları silinir, yeri kalır; tepkileri ve yüklemeleri gider, bütün konuşmalardan çıkar. Misafirin ve aramanın mesajı onun sayılmaz.
- Sunucudaki kişisel space'i dosyalarıyla gider. Paylaşılan space'lerdeki notlar, görevler, panolar ve yorumlar ekipte kalır.
- Owner silemez; sayfada "As its owner, your account stays while the server runs." yazar.
- Silen cihazda sunucunun space'leri kopyalarıyla birlikte kalkar, sunucu listeden çıkar. Aynı e-posta sonra davetle yeni biri olarak gelebilir.
- Web'de, masaüstünde ve telefonda aynı; Help › Server'da bir cümle.

### 2.9 Şikâyet ve engelleme

Apple, insanların içerik paylaştığı uygulamada dört şey ister (App Review 1.2, 29 Aralık'ta okundu); metinde ekip içi mesajlaşma için istisna yok: uygunsuz içeriği süzmek, şikâyet edilebilmesi ve zamanında karşılık verilmesi, rahatsız eden kişiyi engellemek, görünür bir iletişim adresi.

- Mesajın menüsünde Report, kişide Block (29 Aralık, kullanıcı onayladı). Şikâyet sunucunun Owner ve Admin'ine gider.
- Süzme, sunucunun Owner ya da Admin'inin yazdığı Words not allowed listesidir; boş gelir (1 Ocak'ta onaylandı, `design/chat.md` 37). Apple'ın boş listeyi yeterli sayacağı kesin değil.
- İletişim adresi Help'te, Settings sayfasının About bölümünde.
- 3. dilimden önce bitti (10).

## 3. Aramalar

### 3.1 Ses native tarafta

- WKWebView'de mikrofon arka planda kesiliyor (WebKit 233419). CallKit mikrofonu uygulamaya veriyor; WebView'in sesi ayrı bir süreçte çalıştığı için CallKit'le birlikte çalışmıyor (Apple'ın forumdaki cevabı).
- Bu yüzden telefonda arama LiveKit'in Swift SDK'sıyla native'dir. Sunucu tarafı değişmez: aynı oda, aynı katılma anahtarı (`design/calls.md` 8.3), anahtarı native Keychain'deki oturumla alır.
- Web paketi aramayı eklentiye verir (`call.start`, `call.join`); eklenti durumu geri söyler (bağlandı, sustu, bitti). `callStore` iOS'ta LiveKit'i kendisi açmaz, bu olayları gösterir. Yeşil şerit ve konuşmadaki iz bugünkü gibi web'dedir.

### 3.2 Arama ekranı

- Arama ekranı native'dir (SwiftUI), onaylı telefon mockup'ından (`design/calls.md` 5.2, kararlar 22): üstte ad ve süre, ortada ızgara, altta Mute, ses çıkışı, Camera, Chat, End.
- Ses çıkışı: arama ekranında iOS'un kendi çıkış düğmesi (`AVRoutePickerView`): iPhone, Speaker, AirPods, araba. Sesli arama ahizeden başlar, telefon kulağa gelince ekran kararır; görüntülü arama hoparlörden başlar.
- Chat düğmesi native ekranı küçültür, web'deki konuşma açılır; arama sürer, üstte yeşil şerit.
- Kilit ekranında ve uygulama dışında arama CallKit'in ekranıdır; iOS bunu Dynamic Island'da ve saat şeridinde yeşil gösterir.
- Bugünkü "Keep Scrawl open during the call" notu native'de çıkmaz.

### 3.3 Gelen arama

- Uygulama kapalıyken çalma PushKit'in VoIP push'uyla gelir (4.2'deki aktarıcıdan). Uygulama push'u açar, kimin aradığını okur, hemen CallKit'e söyler; kilit ekranında telefon gibi çalar.
- Apple her VoIP push'unun CallKit'e söylenmesini şart koşuyor; söylenmezse uygulamaya VoIP push'u bir daha gelmez. Açılamayan push da söylenir ve hemen bitirilir.
- Accept: native, Keychain'deki oturumla `POST /api/v1/calls/:id/join` ister ve odaya girer. Decline: `POST /api/v1/calls/:id/decline` (web'in bildirimindeki `/api/v1/push/decline` gerekmez).
- Çalarken telefon 2 saniyede bir `GET /api/v1/calls/:id` ile sorar (`ring`: on, answered, declined, over); başka cihazda açılınca ya da arayan vazgeçince CallKit çalmayı keser. İkinci bir VoIP push'u gönderilmez: iOS onu yeni bir arama diye göstertir.
- VoIP adresi sunucuya ayrı verilir (`POST /api/v1/push/calls`); telefona arama bildirimi ayrıca gitmez, 10 saniyede bir yeniden çalma da. Uygulama açık ve kullanılıyorken web'in çalma sayfası görünür (`design/calls.md` 5.2).

## 4. Bildirimler

### 4.1 Ne değişir

- Mesaj bildiriminde Reply (yazı kutusu) ve Mark as read. Cevap, uygulama açılmadan Keychain'deki oturumla gider.
- Kart ve görev bildirimleri, sabah özeti ve mention bugünkü gibi; dokununca doğru yer açılır.
- Aynı konuşmanın bildirimleri tek grupta toplanır (`threadIdentifier` = konuşma).
- Bir cihazda okunan ya da açılan şeyin bildirimi öbür iPhone'da uygulama açılınca kalkar. Anında kalkması sessiz push ister; iOS onu kısıyor (12/6). Henüz gönderilmemiş olan bugünkü gibi hiç gitmez (`design/notifications.md` 19).
- Aynı telefonda PWA da kuruluysa ikisi ayrı cihazdır, bildirim iki kez gelir. Native ilk açılışta bir kez "Remove Scrawl from your Home Screen" der.

### 4.2 Aktarıcı (Cloudflare Worker)

APNs'in anahtarı uygulamayı yayınlayanda durur, ekiplerin sunucusu tutamaz. Bu yüzden ekibin sunucusu bildirimi `push.scrawlwork.com`'a yollar, o da Apple'a (Android'de Google'a) iletir.

- Ayrı bir Worker'dır; `app.scrawlwork.com`'un Worker'ına dokunmaz. Ücretsiz planda günde 100.000 istek ve istek başına 10 ms işlemci; Apple'ı beklerken geçen süre sayılmaz. Sınır aşılırsa fatura çıkmaz, o günün kalanı hata alır (Error 1027).
- Hiçbir şey yazmaz; yalnız Apple'ın giriş anahtarını (JWT) KV'de tutar. Apple anahtarın 20 dakikadan sık yenilenmesini reddediyor; Worker'ın kopyaları ayrı yaşadığı için ortak yer KV'dir. 50 dakikada bir yenilenir, günde 30 kadar yazma (ücretsiz sınır 1.000).
- Gizli anahtarlar Worker'ın secret'larında: `APNS_KEY` (.p8), `APNS_KEY_ID`, `APNS_TEAM_ID`; Android gelince `FCM_SERVICE_ACCOUNT`. Repoya girmez.
- Kodu `apps/push`. Dışarıya bir Web Push servisi gibi görünür: telefonun adresi `https://push.scrawlwork.com/apns/<production|sandbox>/<token>`, gövde zaten şifreli gelir, olduğu gibi Apple'a geçer (4.4). Workers'tan Apple'a düz `fetch()` yeter; 1 Ocak 2027'de gerçek bir push'la denendi.

### 4.3 Şifreleme

- Telefon kaydolurken bir P-256 anahtar çifti ve 16 baytlık bir sır üretir; gizli yarısı Keychain'de kalır.
- Sunucu içeriği Web Push'un şifrelemesiyle (RFC 8291, `aes128gcm`) şifreler; bugün `web-push` paketiyle yaptığı iş, aynı kod.
- Telefonda bildirim servisi (Notification Service Extension) açar, başlığı ve metni koyar. Açamazsa "Scrawl" ve "New notification" görünür.
- Aktarıcının ve Apple'ın gördüğü: cihaz numarası, türü (mesaj ya da arama), zamanı. Kimden geldiği ve ne yazdığı görünmez.
- APNs'te bildirim en çok 4 KB, VoIP 5 KB. Sunucu metni şifrelemeden önce kısaltır.

### 4.4 Sunucuda

- Göndermek için değişiklik yok: iPhone uygulaması sunucuya sıradan bir Web Push aboneliği verir (`POST /api/v1/push/subscriptions`), adresi aktarıcınındır. Sunucu bugünkü gibi `web-push` ile şifreler ve yollar; aktarıcı 410 derse abonelik silinir. Ayrı tablo, ayrı yol ve ayar yoktur, eski sunucular da gönderir.
- Mesaj bildirimine `seq` eklendi (mesajın konuşmadaki sırası): Mark as read oraya kadar okundu der. Eski sunucunun bildiriminde Mark as read bir şeyi okundu yapmaz.
- VoIP push'un adresi 3. dilimde aynı yolla eklenir.
- Sunucunun README'si ve gizlilik sayfası bir cümleyle söyler: iPhone uygulamasının bildirimleri Scrawl'ın aktarıcısından şifreli geçer.

### 4.5 Uygulamada

- Swift tarafı `gen/apple/Push` ve `gen/apple/Notify`; Rust onu adıyla bulur (`notifications_ask`).
- Gönderilemeyen cevap kaybolmaz: "Your reply was not sent" bildirimi metniyle kalır.
- iOS'a bir bildirimin işlendiği ana thread'de söylenir, yoksa UIKit uygulamayı kapatır.
- WebView'in sayfası ilk dokunuşa kadar odakta olmadığını söyler (`document.hasFocus()`); önde olup olmadığı `inFront()` ile sorulur.

## 5. Dışarıdan Scrawl'a

### 5.1 Paylaşma menüsü

- Safari'de, Fotoğraflar'da, Files'ta Paylaş › Scrawl küçük bir sheet açar: Quick note, Task (Inbox'a), Send in chat (konuşma seçilir).
- Paylaşma uzantısı paylaşılanı App Group'ta `Inbox/`'a yazar (metin, link, dosya); uygulama açılınca işler: Quick note ya da görev olur, dosya `_attachments`'a girer, chat'e gönderilir. Uygulama hemen açılmaz.
- Send in chat için konuşma listesini uygulama son açılışta App Group'a yazar (`share/chats.json`: ad, space, resim).

### 5.2 Siri, Kısayollar, Action button

- App Intents: "Add a task in Scrawl" (Inbox'a; yazı yazınca anlama ile tarih ve saat okunur, Türkçe de) ve "New quick note in Scrawl".
- Kısayollar uygulamasında ve Action button'da hazır görünür (App Shortcuts).
- Intent eklenecek şeyi App Group'ta sıraya yazar (`actions.jsonl`); uygulama açılınca uygular. Siri "Added to Inbox" der.

## 6. Uygulama kapalıyken

### 6.1 Widget'lar

- Tasks: bugünün görevleri; küçük, orta, büyük. Görevin yuvarlağına dokununca biter (iOS 17'nin etkileşimli widget'ı).
- Kilit ekranında bugünün sayısı.
- Widget dosyaları kendisi okumaz: bugünün hesabı (tekrar, saat, liste) çekirdekte. Uygulama Tasks değişince App Group'a küçük bir özet yazar (`widgets/today.json`) ve widget'ı yeniler. Widget'ta biten görev `actions.jsonl`'a girer, uygulama açılınca işlenir.

### 6.2 Spotlight

Not, görev, kart ve kayıt adlarıyla iPhone aramasında çıkar; dokununca uygulamada açılır. Uygulama eklenen, değişen ve silineni `CSSearchableIndex`'e bildirir. İçerik değil yalnız ad ve yeri girer.

### 6.3 Arka planda sync

iOS uygulamayı ara ara arka planda uyandırır (`BGAppRefreshTask`); ne zaman ve ne kadar, iOS'un kararı. Sync motoru WebView'de çalıştığı için arka planda koşup koşmadığı denenmeden bilinmez. Dilimde önce denenir; olmazsa sonraya kalır.

## 7. App Store

- **İnceleme:** kişisel space sunucusuz çalıştığı için inceleyen hesapsız deneyebilir. Chat ve arama için bizim sunucuda (`scrawl.kaanarslan.dev`) bir deneme hesabı verilir.
- **Paketlenmiş web sitesi (4.2):** Apple uygulamanın bir web sitesinden öteye geçmesini ister; kararı inceleyen kişi verir, garantisi yoktur. Karşılığımız: gerçek dosyalar, internetsiz ve hesapsız çalışma, CallKit'li native arama, bildirimde cevap. İlk başvuru 5. dilimden ve TestFlight'ta bir süre denendikten sonra (2 Ocak); paylaşma, widget ve Siri bu itiraza da karşılıktır. Onaylanınca yayın elle başlatılır. Reddedilirse takılınan ekran native yapılır (ilk adaylar alt menü, görev listesi, sohbet).
- **Kurallar:** 2.8'deki hesap silme; 2.9'daki şikâyet ve engelleme; gizlilik dosyası (`PrivacyInfo.xcprivacy`) ve App Store'daki gizlilik etiketi (başvurudan önce koda bakılarak doldurulur; aktarıcı yalnız iletir); şifreleme beyanı (yalnız standart şifreleme).
- **Para:** uygulamada satış yok; lisans sunucudadır (PLAN 5.5). App Store'un ödeme kuralına girmez.
- **Dağıtım:** `ios-v*` etiketi GitHub Actions'ta macOS runner'da derler, App Store Connect API anahtarıyla TestFlight'a yükler. Dahili test (100 kişiye kadar) incelemesiz; App Store'a gönderim elle. Repo açık olduğu için macOS runner ücretsiz.
- **Xcode:** Nisan 2027'den itibaren App Store Connect'e yükleme iOS 27 SDK'sı, yani Xcode 27 ister; GitHub'daki runner'ın da Xcode 27'si kullanılır. Kullanıcının Mac'inde Xcode 27.3 var, derleme ve simülatör orada; Mac mini gerekmez.
- **Sürüm numarası:** masaüstüyle aynı, About'taki tek numara (11'de karar).

## 8. Güvenlik

- Aktarıcı açıktır: her Scrawl sunucusu çağırabilir, sunucular kayıtlı değildir. Bir cihaza ancak numarasını bilen yollar; numara yalnız o kişinin sunucusundadır. Kötüye kullanım görülürse Worker'a numara başına sınır eklenir.
- Uydurma bir bildirim açılamaz, "New notification" olarak görünür; uydurma VoIP push'u CallKit'te hemen biter.
- Keychain öğeleri `AfterFirstUnlock`: kilitli telefonda bildirim açılabilsin diye. Keys'in değerleri bu kapsamda değil, onlar dosyadır.
- Universal link'ler yalnız `app.scrawlwork.com`'dan (bir süre `app.scrawlnotes.com`'dan da) gelir; başka alan adındaki link Safari'de açılır.

## 9. Android (sonra)

Aynı Tauri projesine Android eklenir; çoğu iş aynıdır. Farklar: bildirim FCM'den (aktarıcı ikisini de taşır, 4.2), arama için `ConnectionService`, widget Glance, paylaşma ve kısayollar Android'in kendi yolları. Android'in tasarımı iOS bitince yazılır.

## 10. Dilimler

1. **Temel:** Tauri iOS, App Group klasörü, Keychain, `isTauri`/`isDesktop` ayrımı, linkler, girişler (2.6), klavye çubuğu, saat şeridi, titreşim, eski sürüm uyarısı (2.7), hesap silme, TestFlight ve CI; aktarıcının tek push denemesi (4.2). Biten (29 Aralık): iskelet, App Group klasörü, Keychain, ayrım, klavye çubuğu, saat şeridinin rengi; simülatörde denendi. Hesap silme 12 Aralık'ta bitti.
2. **Bildirimler:** aktarıcı Worker'ı, sunucuda `seq` (4.4), bildirim servisi, Reply ve Mark as read, gruplama; şikâyet ve engelleme (2.9).
3. **Aramalar:** LiveKit Swift SDK, native arama ekranı, ses çıkışı ve ahize, CallKit, VoIP push, başka cihazda açılınca susma.
4. **Dışarıdan giriş:** paylaşma, Siri ve Kısayollar, Action button.
5. **Uygulama kapalıyken:** widget'lar, Spotlight, arka planda sync denemesi.
6. **Yayın:** TestFlight'ta bir süre deneme, sonra ilk App Store başvurusu: gizlilik etiketi, ekran görüntüleri, deneme hesabı (7); Help (iPhone uygulaması, bildirimlerin aktarıcıdan geçtiği).

Bitti sayılır: App Store'dan kurulan Scrawl'da ekran kilitliyken arama sürüyor ve Speaker seçiliyor; uygulama kapalıyken gelen arama kilit ekranında çalıyor; mesaj bildiriminde Reply ile cevap gidiyor; Safari'den paylaşılan link Quick note oluyor; widget'ta bugünün görevi tiklenince bitiyor ve öbür cihazlarda da bitmiş görünüyor.

## 11. Kararlar (onay bekliyor)

Sohbette numaralı liste olarak sunulur; kullanıcı onaylayınca buraya "onaylı" yazılır.

1. Onaylı (12 Aralık): Capacitor değil Tauri; iOS masaüstünün projesine eklenir. Bundle id `app.scrawlnotes`, en düşük iOS 17.4.
2. Onaylı (12 Aralık): arayüz App Store'dan güncellenir, web'den paket inmez (2.7).
3. Onaylı (12 Aralık): PWA'daki veri taşınmaz. Native ilk açılışta bir kez söyler: PWA'da sync'siz kişisel space varsa önce orada OneDrive'a bağlayın, sonra burada aynı klasörü seçin.
4. Onaylı (12 Aralık): kendi hesabını silme sunucunun sayfasında; Owner silemez; chat'teki mesajları silinir, ekibin belgeleri kalır (2.8).
5. Keys Face ID ile açılır; Settings'te, varsayılanı kapalı.
6. Onaylı (1 Ocak): telefonda arama ekranı native, onaylı mockup'ın aynısı.
7. Onaylı (1 Ocak): sesli arama ahizeden, görüntülü hoparlörden başlar; çıkış iOS'un düğmesiyle seçilir.
8. Bildirim düğmeleri yalnız mesajda: Reply ve Mark as read.
9. Paylaşma: Quick note, Task (Inbox), Send in chat.
10. Siri: "Add a task in Scrawl" ve "New quick note in Scrawl".
11. Widget: Tasks (bugün, tiklenebilir) ve kilit ekranında sayı.
12. Spotlight'ta yalnız adlar.
13. Arka planda sync önce denenir; olmazsa sonraya.
14. Native ilk açılışta bir kez "Remove Scrawl from your Home Screen" der (iki kez bildirim gelmesin).
15. Onaylı (12 Aralık): iOS uygulamasının sürüm numarası masaüstüyle aynı.
16. Onaylı (29 Aralık): ekranlar WebView'de kalır; React Native ya da tamamen Swift seçilmedi. Bir ekran telefonda yetmezse ya da Apple takılırsa yalnız o ekran native yapılır.
17. Değişti (2 Ocak 2027): ilk App Store başvurusu 3. dilimin sonunda değil, paylaşma, widget ve Siri bittikten ve uygulama TestFlight'ta bir süre denendikten sonra. Acelesi yok; App Store incelemeleri uzun sürüyor, sık güncelleme çıkılamaz.
18. Onaylı (29 Aralık): mesajda Report, kişide Block, 3. dilimden önce (2.9).
19. Onaylı (1 Ocak): room aramaları ve toplantılar da CallKit'ten geçer, ekran kilitlenince sürer; yalnız kişi aramaları çalar.
20. Onaylı (1 Ocak): gelen arama Chat'te Turn on'a basılmamış olsa da çalar; iPhone'un sessizi ve Focus'u geçerli kalır.
21. Onaylı (1 Ocak): kişi aramaları Telefon uygulamasının Recents'ında görünür ve oradan geri aranır; room aramaları ve toplantılar görünmez.
22. Onaylı (1 Ocak, mockup "iPhone uygulaması: arama ekranı"): ses düğmesi altta, Mute'un yanında, iOS'un listesini açar, hoparlörde beyaz; Flip camera kendi resminin köşesinde; birebir sesli aramada konuşanın yüzünde yeşil halka, görüntülüde yok, room ve toplantıda çerçeve; kendi resmin yalnız kameran açıkken.

## 12. Dışarıda bırakılanlar (onay bekliyor)

1. **iPhone'un takvimi (EventKit, iCloud):** yalnız iPhone'da çalışır; entegrasyon kuralı her istemciyi ister.
2. **Uygulama içi mikrofon ve ses tanıma:** klavyenin diktesi ve Siri yeter.
3. **Live Activity:** CallKit süren aramayı zaten Dynamic Island'da gösteriyor.
4. **Telefondan ekran paylaşımı:** ayrı bir yayın uzantısı ister. Onaylı (1 Ocak); başkasının paylaştığı görünür.
5. **Space'lerin Files uygulamasında görünmesi (File Provider):** büyük bir iş, istek gelirse.
6. **Sessiz push ile anında sync:** aktarıcının yükünü katlar; iOS da sessiz push'u kısıyor.
7. **iPad'e özel düzen:** iPad'de uygulama masaüstü düzeniyle açılır (4.9 gibi).
8. **Apple Watch.**

## 13. PLAN ve Roadmap'te değişecekler

- PLAN 6: 29. aşama satırı bu belgenin dilimleri ve bitti ölçütüyle; şimdiki iş olarak 27'nin önüne.
- PLAN 5.1 "Mobil (sonra)" satırı: Tauri.
- PLAN 3 "Mobil" satırı, 4.9 "Kapsam" ve 7'deki "Native iOS'ta bildirim" ile "Arama ve toplantı" maddeleri: aktarıcı ve native arama.
- PLAN 5.5: bizim çalıştırdığımız tek şey bildirim aktarıcısı; içerik şifreli, hiçbir şey saklanmaz.
- Roadmap: faz 29 Mobil, her dilim bir kart.

## 14. Kaynaklar

- [Apple: App Review, ortalama 24 saat](https://developer.apple.com/news/?id=uijoypq9)
- [Apple: App Review Guidelines (2.5.2)](https://developer.apple.com/app-store/review/guidelines/)
- [Apple forumu: ASWebAuthenticationSession'ın https dönüşü `webcredentials` ister](https://developer.apple.com/forums/thread/755809)
- [Apple: App Store'a gönderim, Nisan 2027 SDK şartı](https://developer.apple.com/app-store/submissions/)
- [Apple: Developer Program License Agreement (3.3.1(B))](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/)
- [Apple: SDK en düşük gereksinimleri](https://developer.apple.com/news/upcoming-requirements/)
- [Apple: Xcode sürümlerinin sistem gereksinimleri](https://developer.apple.com/xcode/system-requirements)
- [Apple: APNs'e bağlanmak (HTTP/2)](https://developer.apple.com/documentation/usernotifications/establishing-a-connection-to-apns)
- [WebKit 233419: WKWebView'de mikrofon arka planda](https://bugs.webkit.org/show_bug.cgi?id=233419)
- [Apple Forums: CallKit ve WebView'in sesi](https://developer.apple.com/forums/thread/767949)
- [Cloudflare Workers sınırları](https://developers.cloudflare.com/workers/platform/limits/)
- [Cloudflare KV sınırları](https://developers.cloudflare.com/kv/platform/limits/)
- [cloudflare-apns2](https://unpkg.com/@fivesheepco/cloudflare-apns2@13.0.0/README.md)
