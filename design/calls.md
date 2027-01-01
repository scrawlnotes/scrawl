# Sesli ve görüntülü arama ve toplantılar (taslak)

Durum: 3 Aralık 2026. Ekip birebir ve toplantı olarak sesli ve görüntülü arama istedi; sonra Zoom ve Meet gibi toplantı oluşturmayı da.

Sohbette onaylananlar (3 Aralık):

- Görüntüyü ve sesi ekibin kendi sunucusu dağıtır. Medya sunucusu LiveKit'tir (açık kaynak, Apache 2.0) ve Scrawl sunucusunun imajının içindedir: tek imaj, tek container. Bu benim önerimdi; "tek imajla tasarım belgesine geç" diye onaylandı. Fable'a da danışıldı, o da LiveKit'i önerdi.
- Toplantıya linki alan herkes katılır, hesabı olmayan da; şifre isteğe bağlıdır. Toplantı dört yoldan oluşur: hemen başlatmak, sonrası için link, ileri tarihe planlamak, tekrarlayan. Bu ikisi Kaan'ın kendi seçimi.
- Kararlar sohbette numaralı liste olarak sunuldu. Kaan üç maddeyi değiştirdi, "kalanı ok" dedi (14. bölüm):
  - Meetings ayrı bir yerdir: kenar çubuğunun altındaki Files, Mentions ve Trash'in olduğu bölümde.
  - Arama ve toplantı içinde chat vardır; toplantının chat'i toplantı bitince kalır.
  - 443 portundan bağlantı (TURN) önce isteğe bağlı diye seçildi; sonra Kaan "şimdilik çıkartalım, istek gelirse ekleriz" dedi. Şimdilik yok (15. bölüm).

Mockup: `design/mockups.html`, Arama ve toplantılar; 3 Aralık'ta onaylandı ("taslak uygun"). Çizerken benim seçtiğim ayrıntılar 13. bölümün sonunda. PLAN'a ve Roadmap'e 16. bölümdeki gibi işlendi.

30 Aralık'ta Meetings'in yerini Calls aldı: aramalar ve toplantılar tek ekranda, tek listede. Kararları ve ekranı 18. bölümde; 2.1, 3.1 ve 5. bölüm ona göre yazıldı.

## 1. Kapsam

### 1.1 Ne için

Ekip kısa bir konuşma ya da toplantı için Zoom'a, Meet'e ya da Slack'e gitmez:

- **Arama:** Chat'teki bir konuşmanın içinden başlar. DM'de ve grup DM'de karşı tarafı çaldırır; room'da Join düğmeli bir mesaj düşer. Konuşmada iz bırakır: kim aradı, kaç dakika sürdü, cevapsız kaldı mı (2).
- **Toplantı:** Meetings'ten oluşturulur, bir linki vardır. Ekipten olmayan da (müşteri, aday) linkle tarayıcıdan katılır. İleri tarihe ve tekrarlayan olarak planlanır; davetliler Tasks'ta ve Takvim'de görür (3).

Scrawl'ın farkı işle bağıdır. Arama sırasında not, görev ve pano aynı uygulamada açıktır; arama küçük bir pencerede sürer (5.1). Toplantının chat'i toplantıdan sonra da okunur.

### 1.2 Yalnız sunucuda

Arama ve toplantı Chat'in olduğu yerde vardır: sunucuda paylaşılan bir space'i olan kişide. OneDrive space'lerinde yoktur; görüntüyü taşıyacak bir sunucu yoktur.

Sunucu aramayı biliyorsa `GET /server`'da `calls: true` der. Eski bir sunucuda ya da aramayı kapatmış bir sunucuda (7.4) arama düğmeleri ve Meetings görünmez.

### 1.3 Ne yapmaz

15. bölümde. Başlıcaları: kayıt ve transkript, DM ve room aramasında misafir, arka plan efekti, telefonda gerçek çalma (CallKit), Cloudflare Tunnel kurulumunda arama, e-postayla davet.

## 2. Arama (DM ve room)

Ölçü piyasadaki dört uygulamanın yardım sayfalarıdır: Slack huddles, WhatsApp, Microsoft Teams ve Google Chat (17). Hiçbirinde room'da arama kimseyi çaldırmaz; DM'de karşı taraf çalar. Bu tasarım da öyledir.

### 2.1 Nereden başlar

- **Calls ekranı:** kişilerin kartlarındaki telefon ve kamera, New call ve listedeki satırlar (18).
- **Ctrl+K ve telefonda Search:** kişinin satırında Message, Call ve kamera (18.5).
- **DM ve grup DM:** konuşmanın başlığında iki düğme vardır, Search'ün solunda: yazılı Call (sesli) ve kamera (görüntülü); telefonda ikisi de simgedir. WhatsApp'ta ve Teams'te de iki ayrı düğmedir.
- **Room:** başlıkta tek düğme vardır, Start call. Arama mikrofonla başlar, kamera kapalıdır; isteyen içeride açar. Slack'te ve Teams'in Meet now'ında da böyledir.
- Sesli başlayan aramada kamera sonradan açılır.
- Konuşmada bir arama sürüyorsa bu düğmelerin yerinde yeşil bir Join düğmesi durur, yanında içindeki kişi sayısı.

### 2.2 Çalma

- DM'de karşı taraf, grup DM'de (en çok 9 kişi) herkes çaldırılır.
- Çalma 45 saniye sürer. Dört uygulamanın sayfalarında süre yazmıyor; 45 saniye benim önerimdi.
- Gelen arama bilgisayarda: kişinin yüzü ve adı, "Incoming call" ya da "Incoming video call", konuşmanın adı. Sesli aramada Decline ve Accept; görüntülüde Decline, Accept with audio ve Accept with video (Teams'teki gibi).
- Gelen arama telefonda: tam sayfa; yüz, ad, altta kırmızı Decline ve yeşil Accept. Görüntülü arama kamerayla açılır, içeride kapatılır.
- Reddedilince arayanda "Mert Kaya declined." yazar, arama kapanır. Grup DM'de reddeden yalnız kendisi için reddeder.
- Kimse açmazsa arayanda "No answer" yazar, arama kapanır. Konuşmadaki iz "Missed call" olur ve aranana bildirimi gider.
- Grup DM'de açmayanlar arama sürerken konuşmadaki Join'den katılır.

### 2.3 Room'da arama

- Start call kimseyi çaldırmaz. Konuşmaya bir mesaj düşer: "Kaan Arslan started a call", içindekilerin yüzleri, süre ve Join.
- Bu mesaj room'un bildirim seçimine uyan bir mesaj bildirimidir (`design/chat.md` 6.1): All messages'ta gelir, Mentions'ta ve Mute'ta gelmez.
- Arama sürerken Chat listesinde room'un adının yanında küçük bir arama simgesi durur.
- Space'in her üyesi katılır; public room'a katılmadan da.
- Son kişi ayrılınca arama biter.

### 2.4 Aramanın içi

- **Düğmeler** (altta, ortada): Mute, Camera, Share screen, Chat, People, Leave (kırmızı). Mute'un ve Camera'nın yanındaki ⌄ cihaz seçimini açar: mikrofon, hoparlör, kamera.
- **Görünüm:** ızgara. Konuşanın kutusunun çevresinde ince bir çerçeve yanar. Kamerası kapalı olanın kutusunda yüzü durur. Birebir aramada karşı taraf büyük, sen köşede küçüksün. Görünüm seçimi yoktur.
- **Ekran paylaşımı:** paylaşılan ekran büyük, yüzler altta bir sırada durur. Aynı anda tek kişi paylaşır; başkası başlayınca öncekininki kapanır. Paylaşanın ekranında "You are sharing your screen" ve Stop sharing yazar. Yalnız bilgisayarda (4).
- **People:** düğmenin üstünde açılan liste: içindekiler, mikrofonu kapalı olanların yanında simge. Toplantıda kapıda bekleyen misafirler de burada (3.6).
- **Ayrılmak:** Leave. Birebir aramada biri ayrılınca arama biter.

### 2.5 Arama içinde chat

- Alttaki Chat düğmesi chat'i açar: bilgisayarda görüntünün sağında, telefonda aramanın üstüne açılan bir sayfa. Zoom, Meet ve Teams'te de böyle. Kapalıyken yeni mesaj gelirse düğmede sayı belirir.
- DM ve room aramasında chat o konuşmanın kendisidir: yazılan konuşmaya gider, arama bitince de orada durur. Yazma kutusu Chat'tekiyle aynıdır (dosya, ses kaydı, çip).
- Toplantının chat'i toplantının kendi konuşmasıdır (3.7).
- Arama ekranı açıkken o konuşmanın bildirimi gelmez (`design/chat.md` 6.3'teki kural).

### 2.6 Konuşmadaki iz

Her arama konuşmada tek bir mesajdır, arama boyunca güncellenir:

| Ne zaman | Mesaj |
|---|---|
| Çalarken (DM) | "Calling…" |
| Sürerken | "Call in progress · 12:04", içindekilerin yüzleri, Join |
| Bitince | "Call · 24 min", katılanların yüzleri; sesli ya da görüntülü simgesi |
| Kimse açmayınca | "Missed call", aranan için kırmızı ve yanında Call back |
| Room'da başlatan tek başına kalıp ayrılınca | "Call ended · nobody joined" |

- Mesajın saati aramanın başladığı saattir.
- Arama mesajı okunmamış sayılmaz ve bildirim vermez. İstisnalar: cevapsız arama aranana, room'da başlayan arama 2.3'teki gibi bildirim verir.
- Mesaja cevap, tepki ve Forward yapılmaz; menüsünde yalnız Copy link vardır.

### 2.7 Birden çok cihaz

- Gelen arama kişinin açık olan her cihazında çalar. Bir cihazda cevaplanınca ya da reddedilince öbürlerinde hemen susar.
- Telefona push gider (8.7). iPhone sessiz bildirim almadığı için cevaplanan aramanın bildirimi telefonda durur; dokununca "This call has ended." der ve DM'i açar.
- Kişi aynı anda tek aramadadır. Başka bir cihazdan katılırsa önceki cihaz aramadan çıkar ve "You joined from another device." der.

### 2.8 Sınırlar

- Bir aramada en çok 20 kişi; toplantı ve misafirler dahil.
- Bir konuşmada aynı anda tek arama olur. Sürerken başlatmak var olana katılmaktır.
- Görüntü en çok 720p. Simulcast açıktır: her kişi üç kalitede gönderir, karşı taraf penceresine yeteni alır. iPhone H.264 gönderir: onu çipi kodlar; LiveKit'in VP8'ini işlemci kodlar ve kamera açıkken bütün telefonu yavaşlatır.

## 3. Toplantılar

Ölçü Google Meet ve Zoom'un yardım sayfalarıdır (17).

### 3.1 Listesi

- Toplantılar Calls ekranında, aramalarla aynı listededir (18). Süren toplantı Now'da, sıradakiler Upcoming'de, bitenler günündedir; sonrası için alınmış linkler Upcoming'in sonunda durur.
- Tekrarlayan toplantı bir kez, sıradaki gününde görünür; altında "every weekday".
- Satırda ad, saat, davetlilerin yüzleri ve Copy link. Tıklayınca toplantının penceresi açılır (3.8).
- Listede açtığın ve davet edildiğin toplantılar vardır. Linki bilip davetli olmayan, listede görmez ama linkle katılır.

### 3.2 Oluşturmak

New meeting'e basınca üç seçenek (Meet'in New düğmesindeki gibi):

- **Start now:** toplantı hemen açılır, arama sekmesinde. Altta "Meeting link copied" toast'ı; link panoya kopyalanır. Adı "Meeting with Kaan Arslan" olur, sonra değişir.
- **Get a link for later:** ad sorulmadan bir link üretilir, pencerede Copy düğmesiyle gösterilir. Toplantı Upcoming'in sonunda durur; o link ne zaman açılırsa toplantı o zaman olur.
- **Schedule…:** ortada açılan pencere:
  - Name
  - Day, Time, Duration (15, 30, 45 dakika, 1 saat, 1.5 saat, 2 saat)
  - Repeat: Never, Every weekday, Every week
  - Invite: sunucudaki kişiler (DM açılabilen herkes, `design/chat.md` 2.2)
  - Password: anahtar; açılınca altı haneli bir şifre üretilir, değiştirilebilir
  - Altta Schedule. Kaydedilince link panoya kopyalanır.

### 3.3 Link ve şifre

- Her toplantının tek ve kalıcı bir linki vardır: `https://<sunucu>/m/<kod>`. Tekrarlayan toplantı hep aynı linki kullanır. Kod tahmin edilemez (10 harf).
- Şifre toplantının penceresinde ekipten herkese görünür, Copy düğmesiyle. Misafirden istenir, ekipten istenmez.
- Linki ekipten biri açarsa sunucunun sayfası "Open in Scrawl" der, uygulama toplantıyı açar (bugünkü davet linki gibi). Aynı sayfada "Join as a guest" de vardır; uygulaması o cihazda olmayan ekip üyesi de katılır.

### 3.4 Davetliler, hatırlatma, takvim

- Davetliye toplantı planlanınca bildirim gider: "Kaan Arslan invited you to Daily standup · Mon 10:00". Değişince ve silinince de.
- Her toplantı başlamadan 5 dakika önce davetlilere hatırlatma: "Daily standup starts in 5 minutes", dokununca ya da tıklayınca toplantının penceresi. Tekrarlayanda her gün.
- Toplantı davetlilerin Tasks'ta (eski adıyla Scheduled) etkinliklerin arasında ve Takvim'de saatiyle görünür, Join düğmesiyle. Sürerken Join yeşildir.
- Davetli olmak katılmanın şartı değildir; davet listede görmek ve haber almak içindir.

### 3.5 Ekipten katılmak

- Sunucudaki herkes linkle ya da Meetings'ten doğrudan girer; toplantıyı açanı beklemez.
- Toplantının içi aramanın içiyle aynıdır (2.4); başlıkta toplantının adı ve Copy link.
- Son kişi ayrılınca o günkü toplantı biter. Link durur; yeniden açılınca yeni bir oturum başlar.

### 3.6 Misafir

- Hesabı olmayan kişi linki tarayıcıda açar. Sayfada toplantının adı, Your name kutusu, şifreliyse Password kutusu, kamera ve mikrofonun önizlemesi, Ask to join.
- Sonra bekler: "Waiting for someone to let you in." İçeride ekipten kimse yoksa: "Waiting for someone from the team to join."
- İçerideki ekip üyelerinde bir kart çıkar: "Ayşe Demir (guest) wants to join", Admit ve Deny; People listesinde de durur. Ekipten herhangi biri kabul eder (Meet'in Ask to join'i gibi).
- Deny edilen "You can't join this meeting." görür. Beş dakika içinde kimse cevap vermezse aynısı; yeniden isteyebilir.
- Misafir yalnız toplantıyı görür: ses, görüntü, ekran paylaşımı (bilgisayarda) ve toplantının chat'i, toplantı sürerken. Chat'i, space'leri, kişileri görmez. Toplantıdan çıkınca hiçbir şeye erişimi kalmaz.
- Misafirin adı herkeste "Ayşe Demir (guest)" yazar.
- Misafir chat'e yalnız yazı yazar, dosya gönderemez.
- Şifre yanlışsa "Wrong password." Bir adresten dakikada en çok 5 deneme.
- Misafir sayfası telefonun tarayıcısında da çalışır.

### 3.7 Toplantının chat'i

- Her toplantının kendi konuşması vardır. Toplantı sürerken arama ekranında Chat'tir (2.5); bitince toplantının penceresinde okunur.
- Tekrarlayan toplantının chat'i tektir; her gün aynı konuşmaya devam eder. Her oturum konuşmaya bir mesaj bırakır: "Meeting · 32 min · 6 people".
- Konuşmanın üyeleri: açan, davetliler ve toplantıya katılan ekip üyeleri. Chat listesinde görünmez, bildirim vermez, okunmamış sayılmaz.
- Misafirin mesajları da konuşmada kalır, adıyla.

### 3.8 Toplantının penceresi

Meetings'te ya da Takvim'de bir toplantıya tıklayınca ortada açılır:

- Ad, gün ve saat, tekrar, açan.
- Link, Copy; şifre varsa şifre, Copy.
- Davetliler.
- Chat: toplantının konuşması, son mesajlar ve Open chat.
- Altta Join (sürüyorsa yeşil), açanda Edit ve Delete.

Edit Schedule penceresini açar. Delete sorar: "Delete Daily standup? The link stops working." Silinen toplantının linki "This meeting no longer exists." der; chat'i silinmez, açanın ve davetlilerin export'unda kalır.

## 4. Cihazlar

| Nerede | Ne çalışır | Kısıt |
|---|---|---|
| Masaüstü, Windows (WebView2) | Ses, görüntü, ekran paylaşımı. Uygulama tepsideyken de arama çalar: canlı kanal açıktır (`design/background.md`). | Quit ile çıkılmışsa çalmaz. |
| Masaüstü, macOS (WKWebView) | Ses ve görüntü. | `Info.plist`'te mikrofon ve kamera metinleri, imzada `audio-input` ve `camera` izinleri gerekir. Mikrofonunki başka bir oturumda eklendi (commit'lenmedi, Mac'te denenmedi); kamerayı bu aşama ekler. WKWebView'da ekran paylaşımı belirsiz: 1. dilimde denenir, çalışmıyorsa Mac'te Share screen görünmez. |
| Tarayıcı (Chrome, Edge, Firefox, Safari) | Ses, görüntü, ekran paylaşımı. Misafir sayfası. | Sekme kapalıyken çalmaz; push yalnız bildirim verir. |
| iPhone, ana ekranda | Ses ve görüntü, uygulama öndeyken. | Gelen arama tek bir bildirimdir: sürekli çalmaz, tam ekran arama ekranı ve Answer/Decline yoktur. Uygulama arka plana geçince ya da ekran kilitlenince mikrofon ve kamera kesilir (WebKit'te kayıtlı hata, 17). Ekran paylaşımı yoktur. |
| Android, ana ekranda | Ses ve görüntü. Ses arka planda sürer. | Kamera arka planda durur. Ekran paylaşımı yoktur. |

iPhone'daki kısıtlar web uygulamasının sınırıdır; Mobil aşamasındaki native uygulama CallKit ile kaldırır (15). Uygulama iPhone'da öne dönünce mikrofonu yeniden ister; WebKit hatasında önerilen yol budur.

## 5. Ekranlar

### 5.1 Masaüstü ve web

- **Konuşmanın başlığı:** DM'de Call ve kamera, room'da Start call (2.1). Arama sürerken yerlerinde yeşil Join ve sayı.
- **Chat listesi:** arama süren konuşmanın adının yanında arama simgesi.
- **Kenar çubuğu:** Chat'in altında Calls, onun altında süren ve başlamak üzere olan aramalarla toplantılar (18.4).
- **Gelen arama:** uygulama penceresinin sağ altında, her şeyin üstünde bir kart (2.2'deki içerikle), çalma sesiyle. Pencere önde değilse ya da uygulama tepsideyse işletim sisteminin bildirimi de çıkar; tıklayınca pencere öne gelir, kart oradadır.
- **Arama sekmesi:** arama ve toplantı kendi sekmesinde açılır: "Call · Mert Kaya", "Call · #dev" ya da "Daily standup". Üstte ad ve süre, ortada ızgara, sağda açıksa chat, altta düğmeler (2.4). Sekme kapatılırsa arama sürer ve küçük pencereye iner; aramadan çıkmak yalnız Leave'dir.
- **Küçük pencere:** başka bir sekmeye geçince uygulamanın sağ altında durur: konuşanın görüntüsü ya da yüzü, ad, süre, Mute, Camera, Leave. Tıklayınca arama sekmesine döner.
- **Kapıdaki misafir:** küçük pencerede de kart olarak çıkar, Admit ve Deny'la.
- Aramadan çıkmadan uygulama kapatılmak istenirse (masaüstünde Quit, tarayıcıda sekmeyi kapatmak): "Leave the call?" sorulur.
- 640 pikselden dar pencerede arama telefondaki gibi görünür (5.2).

### 5.2 Telefon

- **Konuşmanın başlığı:** DM'de telefon ve kamera simgeleri, room'da arama simgesi.
- **Tab bar:** sonda Calls (18.6).
- **Gelen arama:** uygulama açıkken tam sayfa (2.2). Kapalıyken push bildirimi; dokununca bu sayfa açılır.
- **Arama sayfası:** üstte ad ve süre, ortada ızgara (birebirde karşı taraf tam ekran, sen köşede), altta Mute, Camera, Flip camera, Chat, End (kırmızı). Grup aramada ve toplantıda üstte People. Hoparlör seçimi iPhone'da yoktur (8.10).
- **Chat:** aramanın üstüne açılan sayfa; geri ile aramaya dönülür.
- **Sayfadan çıkınca:** arama sürer; ekranın üstünde yeşil bir şerit: "Mert Kaya · 03:12". Dokununca arama sayfasına döner.
- **iPhone'da ilk arama:** bir kez "Keep Scrawl open during the call. On iPhone, leaving Scrawl turns off your microphone." yazar, Got it ile kapanır.

## 6. Sunucunun yükü

Sunucu görüntüyü çözüp yeniden kodlamaz, gelen paketi ilgili kişilere dağıtır (SFU). Bu yüzden işlemci az, bant genişliği çok harcanır.

| Arama | Sunucudan çıkan | Saatte trafik | İşlemci |
|---|---|---|---|
| Birebir sesli | ~0,1 Mbps | ~0,04 GB | yok denecek kadar |
| Birebir görüntülü | ~3 Mbps | ~1,5 GB | çok az |
| 10 kişi sesli | 1–4 Mbps | 0,5–1,5 GB | az |
| 10 kişi görüntülü | 20–30 Mbps | ~10 GB | yarım ile bir çekirdek arası |

Rakamlar tahmindir. İşlemci satırı LiveKit'in eski bir ölçümünden oranlandı: 16 çekirdekte 1.600 akış. Örnek ay: 10 kişilik ekip, her gün 30 dakika görüntülü toplantı ve günde bir saat birebir arama, ~150 GB çıkış.

- İki çekirdekli bir makine aynı anda bir toplantıyı rahat taşır. İki toplantı ve bir video dönüştürme birlikte zorlar.
- ffmpeg (chat'teki videonun H.264 kopyası, `design/chat.md` 27) her zaman düşük öncelikle çalışır (`nice -n 10`); toplantı sürerken ses takılmaz.
- LiveKit'in belleği 3 Aralık'ta imajın içinde, LiveKit'in yük deneme aracıyla ölçüldü (bilgisayardaki Docker'da): boşta LiveKit 48 MB, container 81 MB; iki kişilik görüntülü aramada 66 MB, işlemci bir çekirdeğin ~%10'u; on kişilik görüntülü aramada 132 MB, işlemci ~%27, 31 Mbps. 2 GB'lık sunucu rahat taşır. Help'e 7. dilimde yazılır.
- Bizim İlkbyte sunucumuzun aylık trafik kotası bilinmiyor, panelden bakılacak.

## 7. Kurulum

### 7.1 İmaj

- `apps/server/Dockerfile` LiveKit'in resmi imajından tek dosyayı alır: `COPY --from=livekit/livekit-server:v1.13.11 /livekit-server /usr/local/bin/livekit-server`. Sürüm sabittir; yükseltmek bizim yayınımızla olur.
- Resmi imaj amd64 ve arm64'te var; bizim imajın iki mimarisiyle aynı. Programın katmanı sıkıştırılmış ~38 MB (3 Aralık'ta Docker Hub'da bakıldı, v1.13.11, 25 Ekim 2026).
- Resmi imaj Alpine üzerinde. Program statik Go olduğu için bizim Debian tabanlı imajda çalışmalı; 1. dilimin ilk işi bunu denemektir. Çalışmazsa LiveKit'i kaynağından derleyen bir aşama eklenir.
- LiveKit'in lisans metni (Apache 2.0) imaja `/usr/share/doc/livekit/LICENSE` olarak girer.

### 7.2 Portlar

Ekip iki port daha açar. Görüntü ve ses HTTPS'ten geçmez:

| Port | Ne için |
|---|---|
| 7882/udp | Bütün medya, tek porttan |
| 7881/tcp | UDP'yi kapatan ağlardaki cihazlar için yedek yol |

Sinyal (kim katıldı, hangi görüntüyü istiyor) bugünkü HTTPS adresinden geçer (8.2). Bu iki port da kapalı olan bir ağdaki cihaz (bazı şirket ofisleri, oteller) bağlanamaz (7.6); 443'ten bağlantı (TURN) şimdilik yok.

### 7.3 Kurulum dosyaları

- `compose.yml`: `scrawl` servisine `ports: ["7881:7881", "7882:7882/udp"]`.
- `compose.tunnel.yml`: Cloudflare Tunnel UDP taşımaz ve port açılmaz; bu kurulumda arama çalışmaz. Dosyada `SCRAWL_CALLS: "off"` gelir, düğmeler ve Meetings görünmez.
- `.env.example` ve `apps/server/README.md`: iki port, güvenlik duvarı ve aramanın kapatılması.

### 7.4 Ayarlar

- `SCRAWL_CALLS`: `on` (varsayılan) ya da `off`. `off`'ta LiveKit başlamaz, `calls: false`.
- `SCRAWL_CALLS_IP`: makinenin genel IP'si. Boşsa LiveKit STUN ile kendisi bulur (`use_external_ip`). Bulamadığı ya da yanlış bulduğu kurulumlar için.

Port numaraları değişmez; ekip dışarıda başka bir port isterse Docker'ın eşlemesiyle verir.

### 7.5 Bizim sunucumuz (Coolify)

- Coolify'da uygulamaya iki port eşlemesi: `7881:7881` ve `7882:7882/udp`.
- `ufw allow 7881/tcp` ve `ufw allow 7882/udp`.
- `/etc/ufw/after.rules` ve `after6.rules`'taki DOCKER-USER kuralı bugün dışarıdan container'a yalnız 80 ve 443'ü geçiriyor; bu iki port eklenir.

### 7.6 Bağlanamayan cihaz

Sunucu portların dışarıdan açık olup olmadığını kendisi bilemez. Uygulama bunu bağlanırken anlar: LiveKit'e 15 saniyede bağlanamazsa sunucunun Owner'ı ve Admin'leri "Can't connect the call. The server may need ports 7881 and 7882 open." görür, altında Help'in kurulum sayfasına link. Ötekiler ve misafir "Can't connect the call. Try again in a moment." görür.

## 8. Teknik

### 8.1 LiveKit süreci

- Node sunucusu açılışta `SCRAWL_CALLS` `off` değilse LiveKit'i alt süreç olarak başlatır (`node:child_process`, ffmpeg gibi). Çıkarsa 1, 2, 4… en çok 60 saniye bekleyip yeniden başlatır. Node kapanınca onu da kapatır.
- Ayar dosyasını Node her açılışta yazar (`/data/livekit.yaml`):
  - `port: 7880`, `bind_addresses: [127.0.0.1]`: LiveKit'in API'si dışarıya açılmaz.
  - `rtc.tcp_port: 7881`, `rtc.udp_port: 7882`, `rtc.use_external_ip: true` ya da `SCRAWL_CALLS_IP` varsa `node_ip`.
  - `keys`: ilk açılışta üretilen tek anahtar ve sır, `/data/livekit-keys.json`'da durur. Yedeğe girmez: kaybolursa yenisi üretilir, yalnız o an süren aramalar kapanır.
  - `room.max_participants: 20`, `room.empty_timeout: 30`, `room.departure_timeout: 10`.
  - `webhook.urls: [http://127.0.0.1:8080/api/v1/calls/hook]` (8.8).
  - Tek makine: Redis yok.
- LiveKit'in logları Node'un çıktısına `livekit:` önekiyle düşer; seviye `warn`.
- Sağlık: `GET /api/v1/server`'daki `calls` LiveKit ayaktaysa `true`'dur.

### 8.2 Sinyal Node'dan geçer

- `livekit-client` bağlanırken verilen adresin sonuna `/rtc` ekler ve adresin yolunu korur (2.9.6'dan beri). Uygulama `wss://<sunucu>/api/v1/calls` verir, istemci `wss://<sunucu>/api/v1/calls/rtc`'ye bağlanır.
- Node bu WebSocket'i alır, `ws://127.0.0.1:7880/rtc`'ye sorgusuyla birlikte açar, iki uç arasında çerçeveleri olduğu gibi taşır. Biri kapanınca öbürünü kapatır. `ws` paketi zaten sunucuda.
- `GET /api/v1/calls/rtc/validate` da aktarılır: istemci bağlanamayınca nedenini buradan okur.
- Medya bu yoldan geçmez, 7881 ve 7882'den doğrudan LiveKit'e gider.

### 8.3 Katılma anahtarı

- LiveKit'in anahtarı bir JWT'dir (HS256). Node onu `node:crypto` ile imzalar; yeni bir paket gerekmez.
- İçinde: `iss` anahtarın adı, `sub` kimlik, `name` görünen ad, `video: { room: <arama kimliği>, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true }`, `exp` 10 dakika.
- Ekipten biri için kimlik hesabın kimliğidir. Misafir için `guest:<kimlik>`, ad "Ayşe Demir (guest)", `canPublishSources` kamera, mikrofon ve ekran.
- Arama anahtarı yalnız konuşmanın üyesine verilir; room'da space'in üyesine. Toplantı anahtarı sunucudaki her hesaba ve kabul edilmiş misafire.

### 8.4 Tablolar

Sunucunun SQLite'ına yeni bir göç (`db.ts`):

```sql
calls (id TEXT PK,                 -- ca-xxxxxxxx; LiveKit'teki room'un adı
       chat_id TEXT,               -- DM, room ya da toplantının konuşması
       meeting_id TEXT,            -- toplantının bir oturumuysa
       started_by TEXT,
       video INTEGER,              -- görüntülü başladı
       started_at, answered_at,    -- answered_at: başlatandan başka biri ilk katıldığında
       ended_at,
       message_id TEXT)            -- konuşmadaki izi

call_people (call_id,
             identity TEXT,        -- LiveKit'teki kimlik: hesabın kimliği, misafirde guest:<kimlik>
             rung INTEGER,
             joined_at, left_at, declined_at,
             PK (call_id, identity))

meetings (id TEXT PK,              -- me-xxxxxxxx
          code TEXT UNIQUE,        -- linkteki kod
          name TEXT,
          created_by TEXT,
          starts_at INTEGER,       -- UTC; sonrası için linkte NULL
          duration_min INTEGER,
          repeat TEXT,             -- NULL | 'weekdays' | 'weekly'
          tz TEXT,                 -- açanın IANA saat dilimi; tekrar bu saatle hesaplanır
          password TEXT,           -- NULL ise şifresiz
          chat_id TEXT,            -- toplantının konuşması
          created_at, updated_at, deleted_at)

meeting_invites (meeting_id, account_id, PK (meeting_id, account_id))

meeting_reminders (meeting_id, at INTEGER,   -- 5 dakika kala bildirimi gitmiş zamanlar
                   PK (meeting_id, at))

chats.meeting_id TEXT              -- toplantının konuşmasıysa

guests (id TEXT PK,                -- gu-xxxxxxxx
        meeting_id, name TEXT,
        token_hash TEXT,           -- misafir sayfasının anahtarı
        asked_at, admitted_by, admitted_at, denied_at, left_at)
```

- Arama başlayınca konuşmaya bir mesaj yazılır: `messages.call_id` yeni sütun, `body` boş. Arama değişince mesajın `rev`'i artar; değişiklik bugünkü `changes` akışıyla gider.
- Toplantının konuşması `chats`'te space'i olmayan bir `private` konuşmadır, `meeting_id` dolu. Üyeleri açan, davetliler ve katılan herkestir. Chat listesine, iletme ve aramaya girmez; okunmamış sayılmaz, bildirim ve push göndermez; adı, üyeleri ve ayarı Chat'ten değişmez. Toplantı silinince konuşma kalır. Misafirin mesajında `messages.guest_id` doludur; `author_id` onu içeri alan ekip üyesidir (sütun hesaplara bağlı, boş kalamaz), mesaj misafirin adıyla görünür ve kimse onu düzenleyemez.
- Toplantının zamanlarını sunucu da uygulama da aynı kodla hesaplar (`packages/core/src/meeting-times.ts`): tekrar, açanın saat dilimindeki saatte kalır.
- Şifre düz durur: ekip onu görüp paylaşır. Sunucu ekibin kendisinindir.
- Bitmemiş arama sunucu yeniden başlayınca kapanır: açılışta `ended_at` boş olanlar, LiveKit'te room'u yoksa bitmiş sayılır.

### 8.5 API

`/api/v1` altında. Ekip için bugünkü cihaz anahtarıyla:

| İstek | Ne yapar |
|---|---|
| `POST /chat/:id/calls` `{ video }` | arama başlatır ya da sürene katılır; `{ call, token, url }` |
| `POST /calls/:id/join` | katılma anahtarı; `{ token, url }` |
| `POST /calls/:id/decline` | gelen aramayı reddeder |
| `GET /calls/:id` | aramanın hâli |
| `GET /calls?before=` | biten aramalar ve toplantı oturumları, en yenisi üstte, 20'şer: başlattığın, çaldırıldığın ya da katıldığın, açtığın toplantının oturumları; `{ calls: [{ call, name, direct, deleted, people }], more }`. Çıktığın konuşmanınki gelmez |
| `GET /meetings?from=&to=` | açtığın ve davetli olduğun toplantılar; `from`/`to` verilirse tekrarlar o aralıkta (en çok 120 gün) `times` olarak; uygulama zamanları kendisi hesaplar |
| `GET /meetings/:id` | linkle açılan toplantı, sunucudaki her hesaba |
| `POST /meetings` `{ name, startsAt, durationMin, repeat, tz, invite, password }` | planlar; hepsi boşsa sonrası için link; toplantıyı linkiyle verir |
| `PATCH /meetings/:id`, `DELETE /meetings/:id` | yalnız açan |
| `POST /meetings/:id/join` | oturum yoksa başlatır; `{ call, token, url }` |
| `POST /guests/:id/admit`, `POST /guests/:id/deny` | içerideki ekip üyesi |

Misafir için, anahtarsız, yalnız linkin koduyla:

| İstek | Ne yapar |
|---|---|
| `GET /m/:code` | toplantının adı, açanı, ne zaman olduğu, şifre isteyip istemediği, içeride ekipten biri var mı |
| `POST /m/:code/ask` `{ name, password }` | kapıyı çalar; `{ guest, token }`; şifre yanlışsa 401, kapıda 10 kişi varsa 429 |
| `GET /m/:code/wait` (WebSocket) | ilk mesaj `{ type: "hello", token }`; sonra `waiting { team }`, `admitted { token, url, startedAt }`, `denied`, `ended`, `gone` (toplantı silindi) ve chat'in yeni mesajı `message`. `{ type: "cancel" }` kapıdan ya da toplantıdan çıkar; bağlantı 20 saniye dönmezse misafir gitmiş sayılır |
| `POST /m/:code/messages` `{ body }` (`Authorization: Bearer <token>`) | toplantının chat'ine yazı; yalnız kabul edilmişken ve toplantı sürerken |
| `GET /m/:code/messages?after=` (aynı anahtarla) | bu oturumun chat'i |

Hatalar: 401 şifre ya da misafir anahtarı yanlış, 403 konuşmanın üyesi değil, 404 yok, 410 arama ya da toplantı bitti/silindi, 422 dolu (20 kişi), 429 çok deneme, 503 arama kapalı ya da LiveKit ayakta değil.

### 8.6 Canlı kanal

Bugünkü `/api/v1/live`'a dört olay:

- `{ type: "ring", call, chat, from, video }`: çaldırılan kişinin cihazlarına.
- `{ type: "ring-stop", call, why }`: `answered` (başka cihazında cevapladı), `declined`, `missed` ya da `ended`.
- `{ type: "call", call }`: aramanın hâli değişti (biri katıldı, ayrıldı, bitti); konuşmanın üyelerine.
- Kapıdaki misafirler aramanın hâlindedir: `call` olayındaki `knocking` (`{ id, name }`), içeri alınmış olanlar `guests`. Misafir kapıyı çalınca, kabul edilince ya da reddedilince `call` olayı yeniden gider.
- Toplantılar değişince `{ type: "meetings" }`, açana ve davetlilere; istemci `GET /meetings`'i yeniden çeker.

Misafir canlı kanala bağlanmaz. Kapının cevabı da toplantının chat'i de ona kendi WebSocket'inden gelir (`/m/:code/wait`, 8.5); misafirin LiveKit'te veri göndermesi kapalıdır.

### 8.7 Bildirimler

- **Gelen arama:** o an kullanılmayan cihaza push (mesaj bildirimlerindeki gibi; kullanılan cihaz canlı kanaldan duyar): başlık "📞 <arayanın adı>", gövde "Incoming call" ya da "Incoming video call", `tag: call:<id>`, yüksek öncelik, TTL çalmanın kalan süresi. Dokununca gelen arama sayfası; arama bitmişse DM ve "This call has ended." toast'ı.
- **Yeniden çalma:** arama çaldığı sürece push her 10 saniyede yeniden gider (45 saniyede 4 kez), henüz Accept'e basmamış ve reddetmemiş olanlara. Aynı tag'li bildirim öncekinin yerine geçer ve yeniden öter.
- **Ekranda kalır:** bilgisayarda ve Android'de `requireInteraction`; Android'de uzun titreşim. Konuşmanın sonraki bildirimi (cevapsız arama) arama bildirimini kaldırır.
- **Decline ve Accept bildirimde:** Decline uygulamayı açmaz; worker `POST /api/v1/push/decline`'a tarayıcının aboneliğiyle gider (endpoint ve auth anahtarı: yalnız tarayıcı ve sunucu bilir, cihaz anahtarı gerekmez). Accept uygulamayı açar; arama hâlâ çalıyorsa doğrudan girer, video aramada kamerayla. iPhone bildirimde düğme ve titreşim göstermez; orada gövdeye dokunulur.
- **Cevapsız arama:** bugünkü mesaj bildirimi, "Missed call".
- **Room'da başlayan arama:** mesaj bildirimi, konuşmanın seçimine uyar: "Mert Kaya started a call".
- **Toplantıya davet, değişiklik, silinme ve 5 dakika kala:** bugünkü bildirimler yolu (`notices.ts`, `design/notifications.md`); tıklayınca toplantının penceresi. Hatırlatmaları sunucunun saatlisi atar (`due.ts`'teki sabah bildirimi gibi): her dakika sıradaki 5 dakikaya bakar.
- Masaüstünde gelen arama Windows'ta bugünkü toast yoluyla (`alerts.rs`), macOS'ta bildirim eklentisiyle. Tıklayınca pencere öne gelir.

### 8.8 LiveKit'ten haber

- LiveKit `participant_joined`, `participant_left` ve `room_finished`'ı Node'a gönderir (`webhook`). İstek LiveKit'in anahtarıyla imzalıdır; Node imzayı ve gövdenin SHA-256'sını denetler, yalnız 127.0.0.1'den kabul eder.
- Node bunlarla `call_people`'ı, `calls`'u ve `guests`'i yazar, canlı kanala `call` olayını gönderir. Çökmüş ya da interneti kopmuş istemcinin ayrılması da böyle bilinir.
- Space'ten çıkarılan kişi o space'in sürmekte olan aramalarından, silinen toplantının oturumundan herkes çıkarılır: Node LiveKit'in `RemoveParticipant`'ını ya da `DeleteRoom`'unu çağırır (127.0.0.1:7880, aynı anahtarla).
- İçeride ekipten kimse kalmayınca misafirler de çıkarılır.

### 8.9 Misafir sayfası

- `https://<sunucu>/m/<kod>` sunucunun sayfasıdır (bugünkü `/join/:kod` gibi): toplantının adı, Open in Scrawl ve Join as a guest.
- Join as a guest web uygulamasında misafir sayfasını açar: `SCRAWL_APP_URL`'deki uygulama, `/meet#<sunucu>/<kod>`. Bu sayfa hesap istemez, uygulamanın geri kalanını yüklemez; yalnız toplantı ekranı ve `livekit-client`'tır. Konuştuğu yer ekibin sunucusudur; app.scrawlnotes.com yalnız dosyaları verir.
- Misafir anahtarı `sessionStorage`'da durur; sekme kapanınca gider.

### 8.10 İstemci

- `livekit-client` (npm, Apache 2.0). Ayrı bir parça olarak yalnız arama açılınca yüklenir; uygulamanın açılışını büyütmez.
- `apps/web/src/calls/`: `room.ts` (LiveKit'teki oda: kimler var, cihazlar, düğmeler; uygulamanın sunucularını bilmez), `stage.tsx` (resimler, sahne, alttaki düğmeler), `callStore.ts` (çalıyor, bağlanıyor, bitti; uygulamanın aramaları), `CallView.tsx` (arama ekranı, chat, küçük pencere, gelen arama, kapı kartı), `Calls.tsx` (Calls ekranı, New call, kenar çubuğundaki satırlar, telefonun şeridi), `callList.ts` (kimler aranır, ne sürüyor, sırada ne var), `callHistory.ts` (biten aramalar), `Meetings.tsx` (New meeting ve pencere), `Schedule.tsx`.
- `apps/web/src/meet/`: misafir sayfası (`GuestMeeting.tsx`, `guest.ts`). `main.tsx` `/meet` yolunda uygulamanın yerine yalnız bunu yükler; `room.ts` ve `stage.tsx`'i uygulamayla paylaşır.
- Çalma sesi uygulamadadır (`public/sounds/ring.ogg` ve Safari için `.m4a`). Tarayıcı, sayfada hiç tıklanmamışsa sesi çalmaz; o zaman yalnız görüntü ve bildirim çıkar.
- Arayan, karşı taraf açana kadar yumuşak bir çalma sesi duyar (1 Ocak, onaylı): yalnız kişi aramalarında, beş saniyede bir; seçili hoparlörden, iPhone uygulamasında ahizeden.
- Cihaz seçimi (mikrofon, hoparlör, kamera) bu cihazda hatırlanır (`localStorage`). Hoparlör seçimi tarayıcının izin verdiği yerde görünür (`setSinkId`); iPhone'da yoktur.
- Toplantılar Tasks'a ve Takvim'e Outlook ve Google etkinlikleri gibi sunucudan okunarak girer; dosya değildir. Tasks'ta etkinlikler gibi yalnız açılıştaki hâlde görünür (`design/tasks.md` 7.2).

### 8.11 Güvenlik

- Arama anahtarını yalnız konuşmanın üyesi alır, ömrü 10 dakikadır. Aramanın ve toplantının kimliği tahmin edilemez.
- Misafir yalnız kabul edilince anahtar alır. Misafirin anahtarı yalnız o toplantıya ve yalnız sürerken geçer; Chat'in, dosyaların ve space'lerin API'sine geçmez.
- Kapı çalma ve şifre: adres başına dakikada 5. Bir toplantıda kapıda en çok 10 misafir bekler.
- LiveKit'in API'si yalnız 127.0.0.1'de dinler. Dışarıya açılan yalnız medya portlarıdır; onlar da anahtarsız bir şey kabul etmez.
- Medya WebRTC'nin standart şifrelemesiyle (DTLS-SRTP) gider. Uçtan uca değildir: sunucu ekibin kendisinindir (`design/chat.md` 1.4 ile aynı).
- Sınırlama: hesap başına dakikada 10 arama başlatma, saatte 30 toplantı oluşturma.
- Misafirin yazısı Chat'teki güvenli çiziciyle gösterilir; misafir dosya gönderemez.

## 9. Ajan ve dışa aktarma

- Ajan aramayı ve toplantıyı başlatamaz, katılamaz. `messages` aracı arama mesajını düz satır olarak verir: "Call · 12 min · Kaan Arslan, Mert Kaya" ya da "Missed call".
- Konuşmanın Export'u ve `scrawl-server export` arama mesajını aynı satırla yazar. Toplantının chat'i, açanın ve davetlilerin toplantı penceresinden Export'la alınır.
- Sunucunun yedeği yeni tabloları zaten kapsar.

## 10. Kodda

- **Sunucu:** `apps/server/src/calls.ts` (arama, anahtar, webhook, LiveKit'e istekler), `meetings.ts` (toplantı, tekrar, hatırlatma, misafir), `livekit.ts` (süreç ve ayar dosyası), `app.ts` (yollar, WebSocket aktarımı, `/m/:kod` sayfası), `db.ts` (göç), `chat.ts` (arama mesajı, toplantı konuşması), `live.ts` (olaylar), `push.ts`, `notices.ts`, `due.ts` (hatırlatma), `video.ts` (`nice`), `config.ts` (iki ayar), `export.ts`, `agent.ts`.
- **Kurulum:** `apps/server/Dockerfile`, `deploy/compose.yml`, `deploy/Caddyfile`, `deploy/compose.tunnel.yml`, `deploy/.env.example`, `README.md`.
- **Core:** `packages/core/src/sync/chat.ts` (arama ve toplantı türleri ve istekler).
- **Web:** `apps/web/src/calls/` (8.10), `Chat.tsx` ve `PhoneChat.tsx` (başlıktaki düğmeler), `ChatParts.tsx` (arama mesajı), `chatStore.ts` (olaylar), `Sidebar.tsx` ve `Phone.tsx` (Calls), `Search.tsx` (kişiler), Tasks ve `Calendar.tsx` (toplantılar), `public/push-sw.js` (çalma bildirimi), Help (kurulum, cihazlar, toplantı).
- **Masaüstü:** `apps/desktop/src-tauri/Info.plist` (kamera metni), `Entitlements.plist` (`camera`), `alerts.rs` (gelen arama).
- **Metinler:** `packages/i18n`.

## 11. Testler

- **Sunucu:**
  - Arama anahtarı yalnız konuşmanın üyesine; room'da space'in üyesine. Space'ten çıkan alamaz ve sürmekte olan aramadan çıkarılır.
  - DM'de karşı taraf, grup DM'de herkes çaldırılır; room'da kimse.
  - 45 saniyede cevap yoksa cevapsız; mesaj ve bildirim doğru. Reddedince arayanda "declined".
  - Bir cihazda cevaplanınca öbür cihazlara `ring-stop`.
  - Aynı konuşmada ikinci başlatma var olana katılır. 21. kişi 422.
  - Toplantı: tekrarlayanın sıradaki günleri (hafta içi, haftalık, saat dilimi ve yaz saati), 5 dakika kala hatırlatma bir kez, silinince link 410.
  - Misafir: şifresiz ve şifreli, yanlış şifre ve 429, kabul ve red, içeride ekip yokken bekleme, ekip çıkınca misafirin çıkarılması, misafir anahtarıyla Chat'e ve dosyalara 401, toplantı bitince misafir yazamaz.
  - Webhook: imzasız ya da dışarıdan gelen istek reddedilir; katılma, ayrılma ve bitiş doğru yazılır.
  - LiveKit çökünce yeniden başlar; `calls` arada `false`. `SCRAWL_CALLS=off`'ta LiveKit başlamaz.
  - Sunucu yeniden başlayınca yarım kalan arama kapanır.
- **e2e:** iki ve üç tarayıcı bağlamıyla, Chromium'un sahte kamera ve mikrofonuyla (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`), LiveKit'li imajla:
  - DM'de arama, çalma, cevap, ses ve görüntü geliyor, arama içinde chat, kapatma ve mesaj.
  - Room'da arama, Join, üç kişi.
  - Toplantı planlama, Meetings'te ve Takvim'de görünmesi, linkten misafirin şifreyle girmesi ve kabul edilmesi, toplantı chat'inin sonra okunması.
  - Telefon boyutunda aynı akış.
  - CI ücretsiz kalır: imaj zaten derleniyor.
- **Elle (bitti ölçütü):** ekip bir hafta günlük toplantısını Scrawl'da yapıyor: Windows uygulamasında, Mac'te, tarayıcıda ve iPhone'da. Biri mobil hattan, biri bir şirket ağından katılıyor. Dışarıdan bir misafir linkle telefonundan giriyor. Windows'ta ekran paylaşılıyor. Sunucunun işlemcisi ve belleği toplantıda ölçülüyor.

## 12. Dilimler

1. **Sunucu ve kurulum:** LiveKit imajda ve süreç olarak, ayar dosyası ve anahtar, WebSocket aktarımı, katılma anahtarı, arama tabloları ve API'si, webhook, canlı olaylar, çalma push'u, ffmpeg'in önceliği, compose ve README, bizim sunucuda portlar; Debian'da çalışması, bellek ölçümü ve Mac'te ekran paylaşımı denemesi; testler.
2. **Masaüstü ve web, birebir:** DM'den sesli ve görüntülü arama, çalma, gelen arama, arama sekmesi, küçük pencere, cihaz seçimi, ekran paylaşımı, arama içinde chat, arama mesajı ve cevapsız arama, Windows ve macOS bildirimi, Mac'te kamera izni.
3. **Room ve grup araması:** room'da arama, Join mesajı ve listede simge, grup DM'de çalma, ızgara ve konuşanın işareti, 20 kişi.
4. **Toplantılar:** Meetings (kenar çubuğu, Browse), New meeting'in üç yolu, Schedule penceresi, tekrar, davet ve 5 dakika kala bildirimi, Tasks'ta ve Takvim'de toplantı, toplantının penceresi ve chat'i, Edit ve Delete.
5. **Misafir:** `/m/:kod` sayfası, misafir sayfası, şifre, kapı çalma, Admit ve Deny, misafirin chat'i, sınırlamalar.
6. **Telefon:** arama sayfası, gelen arama sayfası, push'la çalma, arka plandan dönünce mikrofonu yeniden alma, yeşil şerit, Meetings sayfası.
7. **Help ve ajan:** Help'in kurulum, cihazlar ve toplantı sayfaları, ajanın gördüğü satır, export.

## 13. Bu belgeyi yazarken eklenen ayrıntılar

Onaylanan kararları uygularken benim seçtiğim, sohbette ayrıca sorulmayan küçük ayrıntılar. Değiştirmek istediğin olursa söyle:

- Meetings'te sayı yok; satır Files'ın üstünde (3.1).
- Start now'da toplantının adı "Meeting with Kaan Arslan", link kendiliğinden panoya kopyalanır (3.2).
- Duration seçenekleri 15 dakikadan 2 saate (3.2); şifre altı haneli üretilir (3.2).
- Şifre ekipten herkese görünür (3.3).
- Linki açan ekip üyesine "Join as a guest" seçeneği de çıkar (3.3).
- Misafiri ekipten herhangi biri kabul eder; beş dakika cevap yoksa reddedilmiş sayılır (3.6).
- Misafir chat'e yalnız yazı yazar (3.6).
- Tekrarlayan toplantının chat'i tektir (3.7); toplantı chat'i Chat listesinde görünmez, bildirim vermez (3.7).
- Toplantıyı yalnız açan değiştirir ve siler; silinen toplantının chat'i kalır (3.8).
- İçeride ekipten kimse kalmayınca misafirler çıkarılır (8.8).
- Kapıda en çok 10 misafir bekler (8.11).

Mockup'ı çizerken seçtiklerim (taslakla birlikte onaylandı):

- Arama ekranı iki temada da koyu, Meet ve Zoom'daki gibi.
- Misafirin altta People düğmesi yok; kimi alacağına ekip karar verir.
- Meetings listesinde Copy link yalnız üzerine gelinen satırda.
- Bilgisayarda alttaki düğmelerin altında yazı var, telefonda yalnız simge.

## 14. Kararlar (3 Aralık'ta sohbette onaylandı)

Hepsi benim önerimdi. Numaralı listeyi gördükten sonra Kaan 14, 21, 30 ve 32'yi değiştirdi, "kalanı ok" dedi.

**Arama**

1. DM'de iki düğme (sesli, görüntülü); room'da tek Start call, mikrofonla başlar.
2. DM ve grup DM çaldırır; room çaldırmaz, Join'li mesaj düşer.
3. Room'da başlayan arama room'un bildirim ayarına uyar, ayrı ayar yok.
4. Çalma 45 saniye, sonra "Missed call".
5. Bir aramada en çok 20 kişi, toplantı dahil.
6. Arama kendi sekmesinde; başka sekmeye geçince sağ altta küçük pencere.
7. Bilgisayarda gelen arama sağ altta kart ve ses; pencere arkadaysa sistem bildirimi.
8. Telefondaki bildirimde Answer ve Decline yok; dokununca gelen arama sayfası.
9. Izgara, konuşan çerçeveli; ekran paylaşılınca o büyür; görünüm seçimi yok.
10. Ekran paylaşımı yalnız bilgisayarda, aynı anda tek kişi.
11. Sesli başlayan aramada kamera sonradan açılır.
12. Telefonda arama sayfasından çıkınca üstte yeşil şerit; iPhone'da ilk aramada "Scrawl açık kalsın" notu.
13. Her arama konuşmada tek mesaj: "Call in progress · Join", "Call · 24 min" ya da "Missed call".

**Toplantı**

14. Meetings kenar çubuğunun altındaki bölümde, Files, Mentions ve Trash'in yanında; telefonda Browse'da aynı bölümde. New meeting'in üç yolu: Start now, Link for later, Schedule…. (Önerim Chat'in + menüsüydü; Kaan değiştirdi.) 30 Aralık'ta değişti: Calls, Chat'in altında ve telefonda tab bar'da (18).
15. Schedule penceresi: ad, gün, saat, süre, Repeat (Never, Every weekday, Every week), davetliler (sunucudaki kişiler), Password anahtarı.
16. Her toplantının tek, kalıcı linki; tekrarlayan da aynı link.
17. Davetliye oluşturulunca bildirim, 5 dakika kala hatırlatma; toplantı günün listesinde (Tasks) ve Takvim'de Join'le. (Listede "Today" yazıyordu; o ekranın adı artık Tasks.)
18. Sunucudaki kişiler linkle doğrudan girer, açanı beklemez.
19. Misafir linki tarayıcıda açar, adını ve varsa şifreyi yazar; içeriden biri Admit diyene kadar bekler.
20. Misafir yalnız toplantıyı görür: ses, görüntü, ekran paylaşımı; Chat'i ve space'leri görmez.
21. Meetings listesinde yaklaşan ve tekrarlayan toplantılar; Edit ve Delete yalnız açanda. (Önerim Chat listesinin üstüydü; 14'le birlikte ayrı yere taşındı.) 30 Aralık'ta değişti: aramalarla tek liste (18.2).

**Kurulum ve ajan**

22. Cloudflare Tunnel kurulumunda arama ve toplantı kapalı gelir.
23. Bağlanamayınca port uyarısını yalnız sunucunun Owner'ı ve Admin'leri görür.
24. Ajan arama başlatamaz, katılamaz; yalnız "Call · 12 min" satırını görür.

**Sonradan değişenler**

- **30, TURN:** önerim dışarıda bırakmaktı; Kaan nedir diye sordu, açıklamadan sonra "isteğe bağlı" seçti. Ne gerektirdiğini (ikinci alan adı, 443'ü alan adına göre ayıran Caddy eklentisi, bizde Traefik ayarı) sorup öğrenince "şimdilik çıkartalım, sonra istek gelirse ekleriz" dedi (15. bölüm, 15).
- **32, arama içinde chat:** önerim dışarıda bırakmaktı; Kaan: "bazen birileri bir şey yazıyor sürekli, bunun kullanıldığını çok gördüm." Chat girdi; toplantının chat'i bitince kalır (Kaan önerimi seçti). El kaldırma, tepki ve altyazı dışarıda kaldı.

## 15. Dışarıda bırakılanlar (3 Aralık'ta onaylandı)

1–14 benim önerimdi; 15 Kaan'ın kararı.

1. Kayıt ve transkript. Ayrı ve ağır bir servis ister (LiveKit Egress, içinde bir tarayıcı çalışır), 2 GB'lık sunucuya sığmaz.
2. DM ve room aramasında misafir. Misafir yalnız toplantıya girer.
3. Arka plan bulanıklaştırma ve efektler.
4. Uçtan uca şifreleme.
5. Telefondan ekran paylaşımı; telefonun tarayıcısı izin vermiyor.
6. Telefonda gerçek çalma ve kilit ekranında arama (CallKit). Native uygulama ister (29 Mobil); APNs'in VoIP push'u Chat'teki bildirim riskiyle aynı sorunu taşır (`design/chat.md` 6.7).
7. Arama içinde el kaldırma, tepki ve altyazı.
8. Arama sırasında kişi eklemek ya da birini yeniden çaldırmak.
9. E-postayla davet. Sunucu e-posta göndermiyor; link kopyalanıp paylaşılır.
10. Tekrarlayan toplantının yalnız bir gününü değiştirmek ya da atlamak.
11. Telefonla arayarak katılma, webinar, breakout room.
12. Picture-in-picture, aramayı ayrı pencereye almak, paylaşılan ekranda çizim, görünüm seçimi.
13. Cloudflare Tunnel kurulumunda arama; Tunnel UDP taşımaz.
14. Sunucular arası arama.
15. 443 portundan bağlantı (TURN), 7881 ve 7882'yi de kapatan ağlar için. Kaan'ın kararı: şimdilik yok, istek gelirse eklenir. Eklenirse: ikinci bir alan adı (`turn.`), 443'ü alan adına göre ayıran Caddy (layer4 eklentili imaj), bizim sunucuda Traefik'te bir TCP router'ı, LiveKit'te `turn` ayarı.

## 16. PLAN ve Roadmap'te değişecekler

- **3 Verilen kararlar:** "Sesli ve görüntülü arama ve toplantılar" satırı: ekibin sunucusunda, LiveKit imajın içinde; toplantıya linkle misafir.
- **4. bölüm:** yeni "4.14 Arama ve toplantılar"; 4.1'de kenar çubuğunun altında Meetings, 4.9'da Browse'da Meetings; 4.10 Mesajlaşma'daki "Bot ile sesli ve görüntülü arama sonraya kaldı" cümlesi "Bot sonraya kaldı" olur.
- **5.5:** sunucuda yaşayanlar arasında arama ve toplantılar; imajda LiveKit ve iki port.
- **6 Aşamalar:** 32 Arama ve toplantılar, şimdiki iş olarak tabloda 25'in önünde. Sonraya kalanlarda "bot ile sesli ve görüntülü arama" "bot" olur.
- **7 Riskler:** iPhone'da arama (4), port açamayan kurulumlar ve iki portu da kapatan ağlar (7.6).
- **Roadmap:** faz 32, yedi dilim kartı; Backlog'daki ROA-251 ("Sonra: bot ile sesli ve görüntülü arama") "Sonra: bot" olur.

## 17. Kaynaklar

3 Aralık 2026'da bakıldı.

- LiveKit portları: https://docs.livekit.io/transport/self-hosting/ports-firewall/
- LiveKit kurulumu: https://docs.livekit.io/transport/self-hosting/deployment/
- LiveKit ayar örneği: https://github.com/livekit/livekit/blob/master/config-sample.yaml
- LiveKit ölçümü (eski): https://blog.livekit.io/going-beyond-a-single-core-4a464d20d17a/
- `livekit-client`'ın adres yolu (2.9.6): https://socket.dev/npm/package/livekit-client/diff/2.9.6
- LiveKit imajı: Docker Hub `livekit/livekit-server`, v1.13.11, linux/amd64 ve linux/arm64
- iPhone'da arka planda mikrofon: https://bugs.webkit.org/show_bug.cgi?id=239602
- iPhone'da bildirim düğmeleri (2023, doğrulanmadı): https://developer.apple.com/forums/thread/726793
- Slack huddles: https://slack.com/help/articles/4402059015315, https://slack.com/help/articles/4402059023635
- WhatsApp aramaları: https://faq.whatsapp.com/1153602608602452, https://faq.whatsapp.com/829612741557179, https://faq.whatsapp.com/1148204430154253, https://faq.whatsapp.com/1339237313658883
- Teams: support.microsoft.com'da "Start a call from a chat", "Start an instant meeting", "Answer a call", "Multitask during a meeting"; sınırlar https://learn.microsoft.com/microsoftteams/limits-specifications-teams
- Google Chat: https://support.google.com/chat/answer/7653283, https://support.google.com/meet/answer/14932552
- Google Meet, toplantı başlatmak ve misafir: https://support.google.com/meet/answer/9302870
- Zoom, planlama, şifre ve bekleme odası: https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0063160, https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0060501
- Discord'un sayfaları açılmadı.

## 18. Calls ekranı (30 Aralık'ta onaylandı)

Kaan aramayı ve toplantıyı öne çıkarmak, aramayı da kolaylaştırmak istedi: Meetings menünün altındaydı, arama yalnız DM'nin başlığındaydı, eski aramalar bir arada görünmüyordu. Taslak: `design/mockups.html`, Calls.

Kaan'ın kararları:

- Aramalar ve toplantılar ayrı bölümlerde görünmez; tek listedir, satırda yalnız ne olduğu yazar (taslağın ilk hâlinde Meetings ve Recent ayrıydı).
- Telefonda Calls tab bar'da beşinci sekmedir; yer açmak için Search tab bar'dan çıkar, Browse'un sağ üstünde çarkın yanında büyüteç olur (üç yol çizildi, bunu seçti). Aynı gün değişti: simgeler küçük kaldı; Search başlığın altında kutu, Settings altta satır oldu.

Gerisi benim önerimdi, taslakla birlikte onaylandı.

### 18.1 Üstü: kişiler

- Başlıkta New call ve New meeting (3.2).
- Altında aynı space'te olduğun kişilerin kartları: önce şu an Scrawl'da olanlar, sonra en son yazıştıkların, sonra ada göre. Kartta yüz, ad, telefon ve kamera; tek tıkla çaldırır. DM yoksa kendiliğinden açılır.
- En çok altı kart ve "N more" (dar pencerede dört); o da New call'u açar. Telefonda kartlar yana kayar.
- Aranacak kimse ve hiçbir satır yoksa: "No one to call yet", Invite people… ve New meeting.

### 18.2 Tek liste

- **Now:** sürenler, içindeki kişi sayısı ve Join. Bu cihazın içinde olduğunda "Back to the call".
- **Upcoming:** sıradaki üç toplantı (telefonda iki), kalanı "Show N more"; sonrası için linkler en sonda. Başlamasına 5 dakika kalandan başlangıcından 10 dakika sonrasına kadar satırında Join; öteki satırlarda üzerine gelince Copy link.
- **Earlier today, Yesterday ve önceki günler:** bitenler, 20'şer, sonra Show more. DM aramasında arayan bir okla belli olur. Açmadığın arama kırmızıdır, Call back ile; gerisinde sağda aynı türden yeniden arama, room'da ve toplantıda chat'i.
- Her satırda saat, yüz ya da simge, ad, süre, türü (Call, Video call, Meeting) ve kimlerin olduğu. Telefonda tür adın altındadır. Tıklayınca arama da toplantı da kendi penceresini açar (18.8).
- Durum çubuğu: "2 going on now", yoksa "Next: Weekly sync, tomorrow 10:00".
- Sunucu eski sürümse bitenler görünmez, gerisi çalışır.

### 18.3 New call

Bir ya da birkaç kişi seçilir (en çok 8), altta Call ve Video call. Birden çok kişi grup DM'dir: varsa o, yoksa yenisi. Altta kimin çalacağı yazar. Telefonda sheet'tir.

### 18.4 Her yerden görünen

- **Bilgisayarda:** kenar çubuğunda Calls'un altında süren aramalar ve toplantılar, bir de başlamasına 5 dakika kalan toplantı: ad, "3 in" ya da "in 4 min", Join. Sessize alınmış konuşmanın araması burada görünmez, listede görünür.
- **Telefonda:** aynısı tab bar'ın üstünde tek yeşil şerittir, Calls'un kendisi dışında; önce toplantı, sonra arama.

### 18.5 Aramada kişi

Ctrl+K ve telefonda Search kişileri de bulur, en üstte: yüz, ad, Active, ortak space'ler; Message, Call ve kamera. Enter mesajı açar.

### 18.6 Telefon

Tab bar: Browse, Tasks, Calendar, Chat, Calls. Yalnız sunucuda arama varsa; yoksa bugünkü gibi Search, Browse, Tasks, Calendar ve sunucu varsa Chat. Calls'ta üstte iki büyük düğme, kişiler, sonra tek liste.

### 18.7 Geri dönüş (telefon)

Konuşma nereden açıldıysa geri oraya döner: Calls, Search, Browse, bir not. Yalnız bildirimden açılan konuşma Chat listesinin üstünde açılır. Aramanın chat'inde bir linke basılınca arama yeşil şeride küçülür, açılan sayfa görünür.

### 18.8 Arama penceresi

Kaan'ın bulduğu sorundan çıktı: Calls'ta kişiye basınca Chat açılıyor, geri de Chat listesine dönüyordu. Satır artık aramanın penceresini açar, konuşma yalnız Message ile açılır. Taslak: `design/mockups.html`, Calls (arama penceresi). Telefonda sheet'tir.

- **Üstü:** yüz (Active'se yeşil nokta) ya da room'un #'i, ad, aramanın nasıl geçtiği ("Call · 24 min", "Video call · No answer", kırmızı "Missed call"), günü ve saati, room'da space'i.
- **Düğmeler:** kişide ve grupta Message, Call, Video call; room'da Open chat ve Start call; silinmiş toplantıda yalnız Open chat. Sürüyorsa "Going on now" ve Join; bu cihaz içindeyse Back to the call.
- **Altı:** kişide önceki aramalar, dördü ve "Show N more". Room'da ve grupta kimlerin olduğu: başlatan "started it"; grupta gelmeyen "declined" ya da "didn’t answer". Kişiyle ilk aramaysa bu bölüm yoktur.
- Önceki aramalar Calls listesinin okuduğu sayfalardan gelir, sunucuda yeni bir şey yoktur; daha eskisi Show more ile okunur.

### 18.9 Dışarıda

- Room araması yine kimseyi çaldırmaz (2.3).
- Süren aramaya kişi eklemek yine yok (15. bölüm, 8).
