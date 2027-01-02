# Mesajlaşma (taslak)

Durum: 24 Ekim 2026, onaylı. Kapsam sohbette konuşuldu ve şunlara karar verildi:

- Mesajlar sunucunun veritabanında durur, dosya değildir. PLAN 5.5'e istisnadır (1.3).
- Room bir space'e, DM sunucuya aittir.
- Thread yok; WhatsApp'taki gibi alıntılı cevap var.
- Arayüzde A yönü: kenar çubuğunda tek Chat satırı, tek Chat sekmesi. Telefonda tab bar'da Chat sekmesi.
- Bildirim varsayılanları 6.1'deki gibidir.
- Önerilen eklerin hepsi girer: tepki, To task ve To card ile Scrawl çipleri, ajan araçları (DM'ler dahil), room'un medya listesi, dışa aktarma, grup DM.
- Yok: thread, workflow, zamanlanmış mesaj, hatırlatma, durum emojisi, dış link önizlemesi, uçtan uca şifreleme, misafir hesap, mesaj sabitleme ve kaydetme. (Link önizlemesi 24 Kasım'da geldi, 29.)
- Belki ileride: bot, sesli ve görüntülü arama.

Aynı gün 5. bölümdeki çevrimiçi, yazıyor ve okundu önerisi, 15. bölümdeki kararlar ve mockup (`design/mockups.html`, Mesajlaşma bölümü) olduğu gibi onaylandı. PLAN'a 19. aşama olarak işlendi (16. bölüm); Dropbox, S3 ve GitHub 20, Google Drive 21, Mobil 22 oldu. Roadmap'te faz 19, kartlar ROA-243–252. Kod yazılmadı.

## 1. Kapsam

### 1.1 Ne için

Ekip Slack yerine Scrawl'da konuşur: room'lar ve DM'ler; resim, dosya, kod ve ses kaydı; arama, cevap ve forward. Slack'in yorduğu yerler bilerek yoktur:

- Geçmiş hiç silinmez.
- Özellik azdır; her şey günlük işte karşılığını verir.
- Her şey ekibin kendi sunucusundadır.

Scrawl'ın farkı işle bağıdır: mesajdan görev ya da kart açılır, mesajda not, görev ve kart çip olarak durur, ajan konuşmayı okur ve yazar.

### 1.2 Yalnız sunucuda

OneDrive'la iyi çalışmaz:

- OneDrive tarayıcıya "değişti" demez. Mesaj 30 saniye ve üstü gecikmeyle gelir.
- Uygulama kapalıyken bildirim gönderecek bir şey yoktur.
- Klasöre erişimi olan herkes her dosyayı görür. Private room ve DM olmaz.

Chat yalnız sunucuda paylaşılan bir space'i olan kişide görünür. OneDrive space'lerinde konuşma kartın yorumlarında kalır. Sunucu sohbeti bilmeyen eski bir sürümse Chat görünmez: yeni sunucu `GET /server`'da `chat: true` der.

### 1.3 Mesajlar dosya değil

PLAN 5.5 "Doğrudan API'ye bağlı ayrı bir istemci yolu açılmaz" der. Sohbet bunun tek istisnasıdır:

- Space'in her dosyası her üyeye iner. Private room ve DM dosya olursa herkes görür.
- Okunmamışlar, okundu ve bildirim seçimi kişiye özeldir.
- Bildirim göndermek için sunucu mesajı anlamalıdır: kime, hangi room'da, kimin adı geçiyor.
- Yıllarca birikmiş mesaj ve ek her cihaza inmez. Cihazda yalnız son sayfalar önbellekte durur.

Notlar, görevler, panolar ve koleksiyonlar bugünkü gibi dosya kalır; sohbet onlara dokunmaz. Bedeli:

- Ajan mesajlara yalnız sunucunun `/mcp`'sinden ulaşır. Bilgisayardaki `scrawl-mcp` mesajları görmez.
- Dosya biçimi olmadığı için dışa aktarma ayrıca yazılır (10).

### 1.4 Ne yapmaz

- Thread. Yerine alıntılı cevap vardır (3.3).
- Workflow, zamanlanmış mesaj, hatırlatma, durum emojisi.
- Dış link önizlemesi. 24 Kasım'da kaldırıldı: link kısa görünür, altında sayfanın kartı (29).
- Uçtan uca şifreleme: sunucu ekibin kendisinindir, arama da sunucuda çalışır.
- Misafir hesap: sunucuda hesabı olmayan kimse konuşmaz.
- Mesaj sabitleme ve kaydetme.

**Belki ileride:** bot ile sesli ve görüntülü arama. Bu tasarımda yerleri yoktur; gelirse ayrı bir tasarımla gelir.

## 2. Kavramlar

### 2.1 Room

- Bir space'e aittir. Yalnız sunucudaki paylaşılan space'lerde vardır; kişisel space'te yoktur.
- **Public:** space'in herkesi görür. Listesinde soluk durur, `general`'da açıldığı yazar (33. bölüm); katılmadan okur, Join ile katılır. İçindekiler başkasını da ekler (34. bölüm).
- **Private:** yalnız üyeleri görür. Üyelerden biri başkasını ekler. Room'u açan ve space'in Manager'ları birini çıkarır; çıkarılanı içindeki biri yeniden ekler.
- Her space'in bir `general` room'u vardır: sunucu space'i açınca oluşur, space'e katılan herkes içindedir, ondan çıkılmaz. Adı değişir, arşivlenmez.
- Room'u space'in her üyesi açar. Adını ve konusunu, room'u açan kişi ve space'in Manager'ları değiştirir; public'i private, private'ı public de onlar yapar (general hep public). Room'u da onlar arşivler.
- Arşivlenen room okunur, yazılmaz. Listeden kalkar, Browse rooms'ta Archived altında durur. Room silinmez.
- Ad space içinde tektir, en çok 40 karakterdir, yazıldığı gibi kalır. Slack gibi küçük harfe çevrilmez.
- Space'ten çıkarılan kişi o space'in room'larından da çıkar.

### 2.2 DM

- Sunucuya aittir, bir space'e değil.
- İki ya da daha çok kişi arasındadır: grup DM'de sen dahil en çok 9 kişi.
- O sunucuda en az bir paylaşılan space'i paylaştığın herkesle DM açılır.
- Aynı kişilerle tek DM vardır. Mert'le bir DM, Mert ve Elif'le bir grup DM.
- Grup DM'ye sonradan kişi eklenmez. Yeni kişiyle yeni bir grup DM açılır; eski konuşma oraya taşınmaz. Grup büyüyecekse private room açılır.
- DM'den çıkılmaz. Listeden gizlenir (Hide); yeni mesaj gelince geri gelir.
- Biri sunucudan çıkarılınca DM okunur kalır, yazılmaz. Yazma kutusunun yerinde: "Mert Kaya is no longer on this server."

### 2.3 Birden çok sunucu

Chat sekmesi bütün sunucuları birlikte gösterir: önce her sunucunun space'leri, sonra DM'ler. İki sunucu varken DM başlığında sunucu da yazar: "Direct · scrawl.kaanarslan.dev". Forward ve çip yalnız aynı sunucunun içinde çalışır.

## 3. Mesaj

### 3.1 Yazmak

- Mesaj markdown'dır: kalın, italik, üstü çizili, kod, kod bloğu, link, liste, alıntı. Kod bloğunun dili seçilir; renklenir ve kopyalanır.
- Yazma kutusu kart yorumlarının editörüdür. Live preview ve "yazılan yazıldığı gibi kalır" kuralı burada da geçerlidir. Biçim çubuğu Aa düğmesiyle açılır. Notlardaki `/` menüsü yoktur (7 Kasım): mesaj başlık, callout ve çizgi göstermez; markdown tablosu tablo olarak çizilir (1 Ocak 2027, 36), kutuda yazıldığı gibi durur; liste, alıntı ve kod Aa'da ve +'da. Telefonda cümle büyük harfle başlar.
- Masaüstünde Enter gönderir, Shift+Enter alt satıra geçer; kod bloğunda Enter alt satıra geçer. Telefonda Enter alt satıra geçer, Send düğmesi gönderir. Arayüzde kısayol anlatılmaz.
- Yazılıp gönderilmeyen metin konuşmada taslak olarak kalır, bu cihazda. Listede konuşmanın altında "Draft" yazar.
- Yalnız emojiden oluşan mesaj (en çok üç emoji) büyük çizilir; yazının içindeki emoji yazı boyundadır.
- 20 satırdan uzun mesaj katlanır, altında "Show more".
- Gönderilirken saatin yerinde soluk bir saat simgesi durur. İnternet yoksa mesaj kuyrukta bekler, bağlanınca gider. Gidemezse "Not sent", yanında Retry ve Delete.

### 3.2 Düzenleme ve silme

- Kendi mesajını her zaman düzenlersin. Mesajın yanında "edited" yazar; eski hali tutulmaz.
- Kendi mesajını silersin. Metni ve ekleri sunucudan silinir, yerinde "This message was deleted." kalır, cevaplar boşa düşmesin diye.
- Space'in Manager'ları room'larda başkasının mesajını da siler. DM'de yalnız yazan siler.

### 3.3 Cevap

- Mesajın Reply'ı yazma kutusunun üstünde "Replying to Mert Kaya" ve mesajın ilk satırını açar; × ile vazgeçilir.
- Gönderilen cevabın üstünde alıntı durur: kimin olduğu ve ilk satırı, ya da ekin türü ("Photo", "Voice message · 0:14").
- Alıntıya tıklayınca asıl mesaja kayılır, mesaj bir an işaretlenir. Asıl mesaj silinmişse alıntıda "Message deleted" yazar.
- Telefonda mesajı sağa kaydırmak da cevaplar.

### 3.4 Forward

- Forward… penceresinin üstünde mesaj durur. Altında arama ve konuşmalar vardır, son konuşulanlar önce. En çok 5 konuşma seçilir. "Add a message" isteğe bağlıdır; düğme Forward'dır.
- Giden mesajın üstünde "Forwarded from #dev · Mert Kaya" yazar. DM'den gelende room adı yerine "a direct message" yazar.
- Ekler aynı içerikle gider, yeniden yüklenmez.
- Yalnız aynı sunucudaki konuşmalara forward edilir.

### 3.5 Mention

- @ yazınca konuşmadaki kişiler listelenir; seçilen ad mesajda çip olur. Mesajda bir linktir: `[@Mert Kaya](scrawl:person/<id>)`, `@room` için `[@room](scrawl:room)`; `@here` ve `@everyone` da aynı linktir, yazıldığı gibi görünür.
- Room'da listenin sonunda `@room`, `@here` ve `@everyone` vardır: "Notify everyone in #dev". Üçü de aynıdır, room'daki herkese gider; `@here` Slack'teki gibi yalnız çevrimiçi olanlara değil. Slack'ten gelenlerin alışkanlığı için vardır (26 Kasım). DM'de yoktur.
- Ajanlar listede yoktur, çünkü bot yok; ajan mesajı okuyunca bir şey yapmaz.

### 3.6 Tepki

- Üstüne gelince çıkan ilk düğmedir. Altı hızlı tepki vardır (👍 ❤️ 😂 🎉 👀 ✅), sonra aramalı tam liste.
- Mesajın altında çip olarak durur: emoji ve sayı. Kendi tepkin vurguludur, tıklayınca kalkar.
- Kimin bıraktığı (22 Aralık): bilgisayarda üstüne gelince beklemeden bir kutuda büyük emoji ve adlar, sen en sonda (`Mert, Eren, and you`). Telefonda çipe basılı tutunca Reactions sheet'i: her emojinin altında bırakanlar, yüzleri ve adlarıyla.
- Başkasının mesajına koyduğu tepki mesajın sahibine bildirim verir (6.1). Kendi mesajına koyduğun ve kaldırılan tepki vermez.

### 3.7 Scrawl'la bağ

- Yazma kutusunun + menüsünde "Note, task or card…" vardır. Arama penceresi seçme kipiyle açılır; seçilen şey mesaja çip olarak girer: simgesi, adı, yeri. Masaüstünde kenar çubuğundaki bir satırı yazma kutusuna sürüklemek de çip ekler.
- Çipe tıklamak onu sekmede açar, telefonda sayfada. Space'in üyesi değilsen çip soluktur ve "No access" der. Şey bulunamazsa "Moved or deleted" der.
- Kart, görev ve kayıt çipte kimliğiyle durur, taşınınca da bulunur. Not, pano, görev listesi ve koleksiyon yoluyla durur; taşınırsa bulunamaz.
- Çip yalnız aynı sunucudaki space'lerin şeylerini gösterir.
- Mesajın ··· menüsünde To task ve To card vardır. Nottaki To task ve To card penceresi mesajın metniyle açılır; liste ya da pano herhangi bir space'ten seçilir. Görevin ya da kartın açıklamasının sonuna mesaja giden bir link girer: "From #dev · Mert Kaya, Oct 24". Linke tıklayınca Chat o mesajda açılır.

## 4. Ekler

- Yazma kutusunun + menüsü: Photos and files, Code block, Note, task or card. Telefonda Photo library, Camera, File; iPhone'da + doğrudan iPhone'un kendi menüsünü açar (2 Ocak 2027). Masaüstünde dosya sürüklenir ya da yapıştırılır (ekran görüntüsü dahil).
- Gönderilmeden önce ekler yazma kutusunun üstünde küçük resim ya da satır olarak durur, × ile çıkar. Mesaj başına en çok 10 ek.
- **Resim:** mesajda küçük resim olarak durur. Dörde kadar ızgaradır, fazlası "+3". Tıklayınca ortada büyük açılır; oklarla sohbetin diğer resimlerine geçilir; Show in chat, Download.
- **Video:** ilk karesiyle durur, mesajın içinde oynatılır.
- **Dosya:** simge, ad, boyut ve tür; Open ve Download, telefonda Share.
- **Ses:** masaüstünde mikrofon düğmesi kaydı başlatır. Yazma kutusunun yerinde kayıt çubuğu açılır: kırmızı nokta, süre, dalga, Cancel ve Send. Telefonda basılı tutunca kaydeder, bırakınca gönderir. Sola kaydırınca vazgeçer, yukarı kaydırınca kayıt kilitlenir ve Send'e basılana kadar sürer. Kayıt en çok 15 dakikadır. Oynatıcıda oynat düğmesi, dalganın üstünde sürüklenen ilerleme, süre ve hız (1x, 1.5x, 2x) vardır. Kayıt nottaki kaydedicinin biçimindedir: `audio/webm;codecs=opus`, Safari'de `audio/mp4`.
- **Kod:** kod bloğudur, dili seçilir. 15 satırdan uzunsa katlıdır, altında "Show all 48 lines". Copy vardır.
- Yükleme sırasında ilerleme görünür, iptal edilir. Sınır sunucunun `SCRAWL_MAX_FILE_MB`'ıdır. Aşan dosya eklenmez: "Larger than this server takes (1 GB)."

## 5. Çevrimiçi, yazıyor, okundu

Ölçü: konuşmayı kolaylaştırsın, baskı kurmasın.

- **Çevrimiçi:** kişinin bir cihazında Scrawl açıksa ve kullanılıyorsa yüzünün köşesinde yeşil nokta durur. Kullanılıyor demek: pencere önde ya da son 5 dakikada dokunulmuş. Nokta DM listesinde, DM'nin başlığında ("Active") ve room'un kişilerinde görünür. "Last seen" yoktur; nokta yoksa bir şey yazmaz. Tepside gizli duran masaüstü uygulaması çevrimiçi saymaz. Ajanlarda nokta yoktur.
- **Yazıyor:** yazma kutusunun üstünde "Mert Kaya is typing…" yazar. İki kişi yazıyorsa "Mert and Elif are typing…", daha çoksa "Several people are typing…". DM'de ve room'da vardır. Hiçbir yere kaydedilmez; 5 saniye yazılmazsa kalkar.
- **Okundu:** yalnız iki kişilik DM'de vardır. Karşı tarafın okuduğu son mesajında görünür, yalnız konuşmanın sonundaki mesajlarında: karşı taraf yazınca kalkar, cevabı zaten okunduğunu söyler. Bilgisayarda her mesajda aynı yerde, yazının önünde, ilk kelimenin solunda soluk bir göz simgesidir, üstüne gelince "Seen" der. Satır eklemez, okununca ekran kaymaz; göz yeni mesaja geçince eski mesajın yazısı sola döner (10-11 Kasım: altına gelen satır mesajı yukarı itiyordu; satırın sağ ucu mesajdan kopuktu; saatin yanı, başlıksız mesajda sola düştüğü için bir sağda bir solda duruyordu; yazının sonu sinir bozucuydu). Yalnız dosya olan mesajda yazı olmadığından dosyaların üstüne gelir. Telefonda iMessage'daki gibi mesajın altında soluk "Seen" yazar. WhatsApp'taki gibi her mesajda tik yoktur; tek işaret vardır. Grup DM'de ve room'da yoktur. Kapatma ayarı yoktur. Okundu, sunucunun zaten tuttuğu "son okunan"dan gelir; ayrıca bir şey tutulmaz.

## 6. Bildirimler

### 6.1 Ne zaman

- DM'de her mesaj ve mention her zaman bildirim verir.
- Private room'da her mesaj bildirim verir.
- Public room'da da her mesaj bildirim verir; `general` da public'tir. (24 Ekim'de "yalnız mention" yazılmıştı; 26 Kasım'da Slack'teki gibi All messages oldu.)
- `@room`, `@here` ve `@everyone` room'daki herkese bildirim verir.
- Her konuşmada üç seçim vardır: All messages, Mentions, Mute (eski adı Off). Mute'ta bildirim yoktur, okunmamışlar sayıya girmez, ad soluk durur.
- **Mute for a while** (26 Kasım): 1 hour bir saat, Until tomorrow ertesi sabah 09:00'a kadar (cihazın saatiyle). Bu sürede konuşma Mute gibidir; listede adının yanında "until 14:30" yazar. Süre dolunca seçimine döner; sustuğu sürede gelenler sonradan bildirim vermez. Sunucuda `chat_members.muted_until`, `PATCH /chat/:id/me` `{ mutedUntil }` (en çok yedi gün ileri, `null` kaldırır); bir seçim yapmak onu bitirir. `ChatInfo.mutedUntil` yalnız susturulmuşken gelir.
- Kendi mesajın bildirim vermez. Ajanın mesajı insanınki gibi bildirim verir.
- Mesajına başkası tepki koyunca yalnız sana bildirim gelir. All'da da Mentions'ta da gelir, Off'ta gelmez. 6.3'teki kurallar geçerlidir; bir dakikalık beklemede tepki kalkarsa gitmez. Ajanın mesajına konan tepki bildirim vermez. Tepki okunmamış sayılmaz, sayıyı artırmaz.

### 6.2 Nereye

| Nerede | Nasıl |
|---|---|
| Masaüstü uygulaması | Uygulama tepsideyken de çalışır (`design/background.md`). Canlı kanaldan gelen mesajı Windows ya da macOS bildirimi olarak gösterir. Web Push kullanmaz. Uygulamadan Quit ile çıkılmışsa bildirim gelmez. |
| Telefon | Web Push. iOS 16.4'ten beri ana ekrana eklenmiş web uygulamasına gelir, uygulama kapalıyken de. Safari'de sekme olarak açık Scrawl'a gelmez; orada "Add Scrawl to your Home Screen to get notifications" yazar. Android'de Chrome'da gelir. |
| Tarayıcı | Web Push. Tarayıcı açıksa sekme kapalıyken de gelir. |

Bizim tarafımızda hiçbir şey çalışmaz. Sunucu kendi anahtarını üretir ve bildirimi doğrudan tarayıcının push servisine (Apple, Google, Mozilla) gönderir. İçerik şifreli gider; o servisler okuyamaz.

### 6.3 Aynı bildirim iki kez gelmesin

- Bir konuşma ekranda açıksa ve pencere öndeyse o konuşmanın bildirimi hiçbir cihaza gitmez.
- Kişi bir cihazda kullanıyorsa (5. bölümdeki anlamıyla) diğer cihazlarına gidecek bildirim 60 saniye bekler. Bu arada okursa gitmez.
- Bir cihazda okunan konuşmanın bildirimleri masaüstünden hemen kalkar. Telefonda Scrawl açılınca kalkar, çünkü iPhone sessiz bildirim almaz.
- Sayı her cihazda aynıdır.

### 6.4 İçerik ve tıklama

- Başlık: DM'de kişinin adı, room'da "Mert Kaya · #dev", grup DM'de "Mert Kaya · Mert, Elif".
- Gövde: mesajın ilk 140 karakteri, markdown işaretleri olmadan. Resimde "Photo", seste "Voice message · 0:14", dosyada "File: release-notes.pdf".
- Aynı konuşmadan gelenler tek bildirimde toplanır: sonuncusu görünür, altında "3 new messages".
- Tepki: başlıkta tepkiyi koyanın adı, mesajdaki gibi yeriyle; gövdede `Reacted 👍 to: "Good morning"`. Konuşmanın bildiriminin yerini almaz, yanında durur; aynı mesaja gelen yeni tepki öncekinin yerine geçer. Konuşma okununca kalkmaz.
- Bildirime tıklamak Chat'i o mesajda açar.

### 6.5 Sayı

- Sayı okunmamış ve bildirim veren mesajların sayısıdır. Kenar çubuğundaki Chat satırında, telefonda Chat sekmesinde ve uygulama simgesinde görünür.
- iPhone'da ana ekrandaki simgede rozet olarak, Windows'ta görev çubuğundaki simgede, macOS'ta Dock'ta.
- Listede room'un okunmamışı varsa adı kalındır. Sayı yalnız bildirim verenler içindir: DM'de her mesaj, Mentions'ta mention'lar, All'da her mesaj.

### 6.6 Ayarlar

- Konuşmanın başlığındaki zil: All messages, Mentions, Mute, her birinin altında ne demek olduğu; süreli susturulmuşsa "Muted until … · Unmute".
- **Listede sağ tık**, telefonda satıra basılı tutmak (design/chat-settings.html, 26 Kasım): Settings…, Add to favorites (Favorites'te konuşma, okunmamış sayısıyla), Notify me about altında üç seçim, More options › Mute for a while (Until tomorrow, 1 hour) ve Default preferences… (Settings › Notifications), en altta DM'de Hide, room'da Leave room (general'da yok).
- **Settings penceresi**: başlıktaki ⓘ yerine yazılı Settings; ilk sekme General: room'un adı, konusu, türü, en altta Notify me about. DM'de General yalnız bildirim seçimidir.
- **Settings › Notifications** yeni bir bölümdür, her istemcide vardır:
  - "Notifications on this device", açık ya da kapalı. Tarayıcı izin vermemişse yanında Turn on; izin tarayıcının penceresiyle istenir.
  - iPhone'da Scrawl ana ekranda değilse bunun açıklaması.
  - Send a test notification.
  - Varsayılanlar burada değişmez; seçim konuşma başınadır.
- Chat listesinin üstünde, bu cihazda bildirim kapalıysa: "Get notified of new messages." yanında Turn on ve ×. × ile bu cihazda bir daha çıkmaz. Gözden kaçmasın diye sarı: sarı çerçeve ve hafif sarı zemin, yazı büyük, Turn on dolu sarı düğme (2 Aralık, design/mockups.html "Bildirim şeridi gözden kaçmasın").

### 6.7 Native iOS riski

Native iOS uygulaması gelince (Mobil aşaması) web push WKWebView içinde çalışmaz, APNs gerekir. APNs'in anahtarı uygulamayı yayınlayanındır; her ekibin kendi sunucusu onu tutamaz. Mattermost gibi ürünler bunu kendi röle sunucusuyla çözer; bizim sunucumuzda bir şey çalışmaması kararı (PLAN 5.5) bunu dışarıda bırakır. O aşamada karar gerekir; o zamana kadar PWA bildirimi yeter. PLAN 7. bölüme risk olarak girer.

## 7. Arama

- Chat listesinin üstündeki kutu bütün konuşmalarda arar. Sonuçlar konuşmanın yerinde açılır, en yeni üstte.
- Her sonuç: konuşma, yazan, gün ve mesaj; bulunan kelimeler işaretli.
- Sonuçların üstünde filtre çipleri: From, In, Has (Photos, Files, Voice, Code, Links), Date (Today, Last 7 days, Last 30 days).
- Sonuca tıklamak konuşmayı o mesajda açar, mesaj işaretlidir.
- Konuşmanın başlığındaki büyüteç aramayı In o konuşma seçili açar.
- Eşleşme bugünkü aramanın kuralıyla yapılır: kelimenin başından, büyük küçük harf ve aksan farkı gözetilmez, ı ve İ i sayılır. Eklerin adları da aranır.
- Ctrl+K penceresine Messages sekmesi gelir; mesajlar All'da da çıkar, satırda "Message" yazar.
- Telefonda Search sekmesinde Messages, Chat sayfasında arama kutusu vardır.

## 8. Ekranlar

Mockup: `design/mockups.html`, Mesajlaşma.

### 8.1 Masaüstü ve web

- Kenar çubuğunda Upcoming'in altında Chat satırı durur, sayısıyla. Sunucu space'i olmayan kişide yoktur.
- Chat tek sekmedir, Today gibi. Solda konuşmalar, sağda seçili konuşma. Son açılan konuşma bu cihazda hatırlanır.
- **Liste:**
  - En üstte arama kutusu.
  - Her sunucu space'i katlanır bir başlıktır. Üstüne gelince + çıkar: New room… ve Browse rooms….
  - Başlığın altında room'lar ada göre sıralıdır; private room'un yanında kilit vardır. Katılınmayan public room'lar altta, soluktur (33. bölüm).
  - Sonra Direct gelir, + ile New message…. Son konuşulan üsttedir; yüz ve çevrimiçi noktasıyla.
  - Okunmamış konuşmanın adı kalındır, sayısı sağdadır. Off konuşma soluktur.
- **Konuşma:**
  - Başlıkta ad, konu, kişi sayısı, Search, zil ve Info.
  - Mesajlar arasında gün ayırıcıları (Today, Yesterday, Thursday, Oct 22) ve "New" çizgisi.
  - Aynı kişinin beş dakika içindeki mesajları başlıksız, alt alta durur.
  - Mesajın üstüne gelince sağda düğmeler: React, Reply, Forward, ···. ··· menüsünde (Claude Code gibi) yazı seçiliyse önce Copy, sonra Edit, Copy message (biçimsiz, okunduğu gibi), Copy message as Markdown, To task, To card ve Delete.
  - Altta yazma kutusu: "Message #dev", +, Aa, @, emoji, mikrofon ve Send.
- **Info penceresi** ortada açılır, Slack'in kanal ayrıntıları gibi (3 Aralık 2026, 31. bölüm): adın altında zil düğmesi; About, People (`general`'da yok), Media, Files, Voice, Links ve room'u değiştirebilene Settings; About ve Settings kartlardır.
- New room, Browse rooms, New message ve Forward ortada açılan pencerelerdir.
- 640 pikselden dar pencerede liste ve konuşma ayrı ayrı görünür, telefondaki gibi; konuşmanın başında geri oku vardır.

### 8.2 Telefon

- Tab bar'da beş sekme: Recent, Browse, Today, Search, Chat. Chat'te rozet. Sunucu space'i yoksa Chat sekmesi yoktur.
- Chat sayfası: büyük başlık ve yanında +, arama, bildirim şeridi, çipler ve room'larla DM'lerin tek listesi (26. bölüm). + New message, New room ve Browse rooms'u açar.
- Konuşma bir sayfadır. Başlığa dokununca Info sayfası açılır.
- Mesaja basılı tutunca mesaj öne çıkar; üstte tepkiler, altta işlemler. Tepkinin çipine basılı tutunca kimin bıraktığı açılır (3.6). Sağa kaydırmak cevaplar.
- Ses kaydı: basılı tut, sola kaydır, yukarı kaydır (4).
- Forward bir sheet'tir.

## 9. Ajan

- Sunucunun `/mcp`'sine iki araç eklenir. Araç sayısı az kalır.
  - `messages`: konuşmaları okunmamışlarıyla verir. Bir konuşmanın mesajlarını `since` ve `limit` ile verir. `query`, `from`, `in`, `has` ve `since` ile arar. Eklerin adını, türünü ve boyutunu verir.
  - `send_message`: bir room'a ya da DM'e (kişinin adıyla) markdown bir mesaj yazar, `replyTo` ile cevaplar. Ek gönderemez.
- Ajan kişinin gördüğünü görür, DM'ler dahil. Ajanın okuması okundu sayılmaz.
- Ajanın mesajı kendi kimliğiyle görünür: kare yüz, "Claude Code (Laptop) · Kaan".
- Bilgisayardaki `scrawl-mcp`'de bu araçlar yoktur (1.3).
- Rehbere (`scrawl://guide`) bir bölüm girer: ne zaman yazılır (iş bitti, soru), ne zaman yazılmaz.

## 10. Dışa aktarma ve yedek

- Sunucunun yedeği sohbeti zaten kapsar (`scrawl.db` ve `blobs/`).
- Konuşmanın Info penceresinde Export…: konuşma markdown olarak, ekleriyle bir zip'tir. Her konuşmada vardır, DM'de de; herkes kendi konuşmalarını alır.
- Biçim: her ay bir dosya, `2026-10.md`. Gün başlıkları, her mesaj `**Mert Kaya** 10:12` satırı ve gövdesi. Cevap alıntıyla, forward "Forwarded from" satırıyla yazılır; ekler `_attachments/`'e linktir.
- `scrawl-server export <space>` zip'e `Chat/<room>/2026-10.md` ve `Chat/_attachments/` ekler, private room'lar dahil; bu, sunucu sahibinin komutudur. DM'ler girmez.

## 11. Teknik

### 11.1 Tablolar

Sunucunun SQLite'ına (`node:sqlite`) yeni bir göç (`db.ts`, `MIGRATIONS`):

```sql
chats (id TEXT PK,                  -- ch-xxxxxxxx
       kind TEXT,                   -- 'public' | 'private' | 'direct'
       space_id TEXT,               -- room'da; DM'de NULL
       name TEXT, topic TEXT,
       general INTEGER DEFAULT 0,   -- space'in general'ı
       created_by, created_at, archived_at,
       last_seq INTEGER,            -- son mesajın sırası
       rev INTEGER)                 -- değişiklik akışındaki yeri
       UNIQUE (space_id, name COLLATE NOCASE) room'larda

chat_members (chat_id, account_id, added_by, joined_at, left_at,
              read_seq INTEGER,     -- son okunan mesajın sırası
              notify TEXT,          -- 'all' | 'mentions' | 'off'; NULL türün varsayılanı
              hidden INTEGER,       -- DM listeden gizlendi
              rev INTEGER, PK (chat_id, account_id))

messages (id TEXT PK,               -- istemcinin ürettiği; aynı id ikinci kez gelirse aynı mesaj döner
          chat_id, seq INTEGER,     -- konuşmada 1, 2, 3…
          author_id, agent_id,      -- agent_identities'ten; insan yazdıysa NULL
          body TEXT,                -- markdown; mention ve çip birer link
          mentions_room INTEGER,    -- @room
          reply_to TEXT,
          forward_of TEXT, forward_from TEXT,  -- kaynak mesaj; o anki konuşma ve yazan adı (JSON)
          created_at, edited_at, deleted_at,
          rev INTEGER, UNIQUE (chat_id, seq))
          INDEX (chat_id, rev)

message_files (message_id, n, hash, name, type, size,
               width, height, duration, thumb,   -- thumb: küçük resmin hash'i
               PK (message_id, n))

mentions (message_id, account_id, PK (message_id, account_id))

reactions (message_id, account_id, emoji, at, PK (message_id, account_id, emoji))

push_subscriptions (endpoint TEXT PK, account_id, device_id,
                    p256dh, auth, created_at, failed_at)

messages_fts  FTS5, içeriksiz (content=''), rowid = messages.rowid,
              tokenize 'unicode61 remove_diacritics 2'
```

- `rev` sunucuda tek bir sayaçtır. Konuşmayı, üyeliği ya da mesajı değiştiren her yazma onu bir artırır ve satıra yazar: yeni mesaj, düzenleme, silme, tepki, okundu, ad. Dosyalardaki `seq`'in sohbetteki karşılığıdır.
- Silinen mesajın `body`'si boşalır, `message_files` ve `mentions` satırları ve arama satırı silinir. `blobs/`'taki içerik kullanılmayan içeriklerin temizliği gelene kadar durur (`design/server.md` 4.3).

### 11.2 API

`/api/v1` altında, bugünkü cihaz anahtarıyla:

| İstek | Ne yapar |
|---|---|
| `GET /chat` | konuşmalar: tür, ad, space, üyeler, son mesaj, `readSeq`, okunmamış ve bildirimli sayısı, `notify`; ayrıca `cursor` |
| `GET /chat/:id` | tek konuşma |
| `GET /spaces/:id/rooms` | Browse rooms: space'in public room'ları, kişinin içinde olduğu private'lar ve arşivlenenler |
| `GET /chat/changes?cursor=N` | o imleçten sonra değişen konuşmalar, üyelikler ve mesajlar (yeni, düzenlenen, silinen, tepkisi değişen); konuşma başına en çok 100 yeni mesaj, fazlası `more`; `joinable`: kişinin katılmadığı public room'lar (33. bölüm) |
| `GET /chat/:id/messages?before=&after=&around=&limit=` | mesajlar; `around` bir mesajın çevresi (arama, cevap, bildirim) |
| `POST /chat/rooms` `{ space, name, topic, kind, members }` | yeni room; ad varsa 409 |
| `POST /chat/direct` `{ people }` | o kişilerle DM: varsa o, yoksa yenisi |
| `PATCH /chat/:id` `{ name, topic, kind, archived }` | açan ya da space'in Manager'ı |
| `POST /chat/:id/join` | public room'a katılmak |
| `POST /chat/:id/members` `{ accounts }`, `DELETE /chat/:id/members/:account` | room'a eklemek; Leave (kendin) ya da room'dan çıkarmak (açan ya da space'in Manager'ı); `general`'da ikisi de yok (34. bölüm) |
| `PATCH /chat/:id/me` `{ notify, hidden }` | bildirim seçimi, Hide |
| `POST /chat/:id/read` `{ seq }` | okundu; geri gitmez |
| `POST /chat/:id/messages` `{ id, body, replyTo, files, forwardOf }` | gönder; `{ seq, rev, at }` |
| `PATCH /chat/messages/:id` `{ body }`, `DELETE /chat/messages/:id` | düzenle, sil |
| `PUT` / `DELETE /chat/messages/:id/reactions/:emoji` | tepki |
| `POST /chat/files` (gövde dosya) | `{ hash, size }` |
| `GET /chat/files/:hash` | içerik; yalnız o içeriği taşıyan bir mesajın konuşmasındaysan |
| `GET /chat/search?q=&from=&in=&has=&since=&until=&before=` | sonuçlar, sayfa sayfa |
| `GET /chat/:id/export` | zip (10) |
| `GET /push/key`, `POST /push/subscriptions`, `DELETE /push/subscriptions`, `POST /push/test` | push |

Hatalar: 403 konuşmanın üyesi değil, 404 yok, 409 ad alınmış, 410 room arşivli (yazarken), 413 sınırdan büyük, 422 sınır aşıldı (uzunluk, ek sayısı, kişi sayısı).

### 11.3 Canlı kanal

Bugünkü `/api/v1/live` kullanılır (`live.ts`). Sunucudan:

- `{ type: "message", chat, message }`: yeni mesajın kendisi; istemci bir istek daha atmadan gösterir.
- `{ type: "chat", cursor }`: başka bir değişiklik var; istemci `changes`'i çeker.
- `{ type: "typing", chat, account }`.
- `{ type: "presence", active: [...] }` bağlanınca, `{ type: "presence", account, active }` değişince; yalnız space paylaşılan kişiler için.

İstemciden:

- `{ type: "active", active, viewing }`: pencere öne gelince, arkaya gidince, konuşma değişince.
- `{ type: "typing", chat }`: yazarken en çok 3 saniyede bir.

Olaylar yalnız o konuşmanın üyelerine gider. Bağlantı koparsa istemci yeniden bağlanınca `changes`'i çeker.

### 11.4 Push

- Sunucuda `web-push` paketi (saf JS, yerel derleme yok). Şifreleme RFC 8291, sunucunun kimliği VAPID (RFC 8292).
- VAPID anahtarı ilk açılışta üretilir, `/data/vapid.json`'da durur, yedekte vardır.
- Gönderilen: `{ chat, message, title, body, badge, tag }`. TTL bir gün; DM ve mention için yüksek öncelik. Push servisi 404 ya da 410 dönerse abonelik silinir.
- Karar sunucudadır. Yeni bir mesajda yazan dışındaki her üye için, kural tutuyorsa (6.1):
  1. Bir cihazında o konuşma ekranda ve önde ise kimseye gitmez.
  2. Kişi bir cihazda kullanıyorsa 60 saniye bekler, yoksa hemen gider.
  3. Gitmeden önce `read_seq` mesaja ulaşmışsa gitmez.
  4. O an kullanılan cihaza push gitmez; ona canlı kanal yeter.
- Bekleyenler süreçte durur; sunucu yeniden başlarsa düşer. Kabul edilebilir: mesaj kaybolmaz, yalnız bildirimi gitmez.
- Service worker (`apps/web/sw/sw.js`): `push` bildirimi gösterir (`tag` konuşmanın kimliği, `renotify`) ve `navigator.setAppBadge(badge)` yapar. `notificationclick` uygulamayı açar ya da öne getirir, Chat'i o mesajda açar.
- Masaüstü: `tauri-plugin-notification`. Canlı kanaldan gelen mesaj, konuşma önde değilse bildirim olur. Tıklayınca pencere açılır, mesaj gösterilir. Sayı Windows'ta görev çubuğu simgesinin üstünde (`set_overlay_icon`), macOS'ta Dock'ta (`set_badge_count`).

### 11.5 İstemci

- `packages/core/src/chat/`: türler, API istemcisi (`ChatClient`), değişiklik akışını önbelleğe işleyen birim, mention ve çip linklerinin okunması ve yazılması, export'un markdown'ı.
- Önbellek: IndexedDB, sunucu ve hesap başına bir veritabanı: konuşmalar, mesajlar (konuşma ve `seq` dizini), kuyruk. Konuşma başına son 500 mesaj; daha eskisi kaydırınca sunucudan gelir. Masaüstü de aynı IndexedDB'yi kullanır (WebView).
- Ekler: Cache Storage'da hash ile. Küçük resimler hep, büyük dosyalar açılınca iner. Resim `fetch` ile anahtar başlığıyla alınır, blob URL'le gösterilir; `<img src>` başlık taşıyamaz.
- Kuyruk: mesaj gönderilmeden önce istemcinin ürettiği kimlikle yazılır. Bağlanınca sırayla gider; sunucu aynı kimliği ikinci kez yazmaz.
- Taslaklar: konuşma başına, bu cihazda (`localStorage`).
- Gönderilmeden önce küçük resim istemcide üretilir (en çok 1280 piksel, WebP, Safari'de JPEG); videonun ilk karesi ve sesin süresi de istemcide ölçülür. Sunucu videoyu H.264'e çevirir ve ölçülemeyenin ölçüsünü doldurur (27).

### 11.6 Arama

- `messages_fts` içeriksizdir. Satırı core'un `fold`'undan geçmiş metindir: büyük küçük harf, aksan, ı ve İ (`packages/core/src/search.ts`); markdown işaretleri atılmış gövde ve eklerin adları.
- Sorgu: her kelime `"kelime"*` ve VE ile. Sonuç üyelikle (`chat_members`) ve filtrelerle birleşir. En yeni üstte, sayfa başına 50.
- İşaretleme sunucuda değil, uygulamada yapılır; bugünkü aramanın eşleştiricisiyle.
- Bu bilgisayardaki Node 24.14'te `node:sqlite` FTS5'i taşıyor ve `remove_diacritics` çalışıyor: "musteri*" "Müşteri"yi buluyor.

### 11.7 Güvenlik

- Her istek konuşmanın üyeliğini denetler. Public room'u space'in üyesi katılmadan okur.
- Dosya yalnız o içeriği taşıyan, silinmemiş bir mesajın konuşmasındaki kişiye verilir.
- Markdown uygulamada bugünkü güvenli çiziciyle gösterilir, ham HTML yoktur. Dış link tarayıcıda açılır; `scrawl:` linkleri (mention, çip, mesaj) uygulamanın içinde açılır.
- Sınırlama: hesap başına 10 saniyede 30 mesaj; yazıyor olayı 3 saniyede bir.
- Space'ten çıkarılan kişinin canlı kanalı o space'in konuşmalarından olay almaz.

### 11.8 Sınırlar

Mesaj 40.000 karakter; mesaj başına 10 ek; ses kaydı 15 dakika; grup DM 9 kişi; forward 5 konuşma; room adı 40 karakter; dosya `SCRAWL_MAX_FILE_MB`.

## 12. Kodda

- **Sunucu:** `apps/server/src/chat.ts` (konuşmalar, mesajlar, okundu, değişiklik akışı), `chatsearch.ts`, `push.ts`, `live.ts` (yeni olaylar), `db.ts` (göç), `app.ts` (yollar), `export.ts` (Chat klasörü), `agent.ts` (iki araç; dosyalara dayanmadığı için `packages/agent`'ta değil, sunucuda).
- **Core:** `packages/core/src/chat/` (11.5).
- **Web:** `Chat.tsx` (sekme, liste, konuşma), `ChatMessage.tsx`, `ChatComposer.tsx`, `ChatInfo.tsx` (Info, New room, Browse rooms, New message, Forward), `PhoneChat.tsx`, `chat.ts` (önbellek ve canlı kanal), `notify.ts`; `Sidebar.tsx` (Chat satırı), `Settings.tsx` (Notifications), `Search.tsx` (Messages), `Phone.tsx` (beşinci sekme), `sw/sw.js`.
- **Masaüstü:** `apps/desktop/src-tauri`: bildirim eklentisi ve simgedeki sayı.
- **Metinler:** `packages/i18n`.

## 13. Testler

- **Sunucu:**
  - Üyelik: private room ve DM'in mesajı, dosyası, araması ve canlı olayı başka kimseye gitmez. Space'ten çıkan erişimini kaybeder.
  - Aynı kimlikle ikinci gönderim tek mesaj olur. `seq` sırası doğrudur.
  - `changes` ve `rev`: düzenleme, silme, tepki ve okundu akışa girer.
  - Silinen mesajın metni, ekleri ve arama satırı gider.
  - `general`: oluşur, herkes içindedir, çıkılmaz.
  - Grup DM: aynı kişilerle tek DM, 9 kişi sınırı.
  - Arşivli room'a yazılmaz.
  - Bildirim kararı: kurallar, ekranda olan konuşma, 60 saniye ve okunursa gitmemesi, ölü abonelik.
  - Arama: aksan, ı ve İ, kelime başı, filtreler, üyelik.
  - Export: biçim ve DM'lerin girmemesi.
  - Ajanın iki aracı.
- **Core:** değişiklik akışının önbelleğe işlenmesi, kuyruk, mention ve çip linkleri, export markdown'ı.
- **Elle (bitti ölçütü):** ekip bir hafta Slack yerine Scrawl'da konuşuyor: masaüstünde, web'de ve iPhone'da. Telefon kilitliyken DM bildirimi geliyor; masaüstünde okununca telefona gelmiyor. Bir ses kaydı iPhone'dan gidip Windows'ta çalınıyor. Geçen haftanın bir mesajı aranıp bulunuyor.

## 14. Dilimler

1. **Sunucu:** tablolar; room, `general`, DM ve grup DM; mesaj (gönder, düzenle, sil, cevap, forward, tepki); okundu; ekler; değişiklik akışı; canlı olaylar (mesaj, yazıyor, çevrimiçi); testler.
2. **Masaüstü ve web, konuşma:** Chat satırı ve sekmesi, liste, konuşma, yazma kutusu, cevap, mention, tepki, düzenleme ve silme, okunmamış ve New çizgisi, yazıyor, çevrimiçi ve Seen, önbellek ve kuyruk, taslak.
3. **Ekler ve bağ:** resim, video, dosya, ses kaydı ve oynatıcı, kod bloğu, Forward, Scrawl çipleri, To task ve To card.
4. **Room'lar:** New room, Browse rooms, New message (grup DM dahil), Info (People, Media, Files, Voice, Links), arşiv, Leave, Hide, Export.
5. **Telefon:** Chat sekmesi ve sayfaları, basılı tutma, kaydırarak cevap, basılı tutarak ses kaydı, Forward sheet'i.
6. **Bildirimler:** push ve service worker, masaüstü bildirimi, sayı ve rozet, zil, Settings › Notifications, iki kez gelmemesi.
7. **Arama:** FTS, Chat'te arama ve filtreler, Ctrl+K'da ve telefonda Messages.
8. **Ajan ve sunucunun export'u:** `messages`, `send_message`, rehber, `scrawl-server export`'ta Chat.

## 15. Kararlar (24 Ekim'de onaylandı)

1. Çevrimiçi, yazıyor ve okundu 5. bölümdeki gibi olsun: yeşil nokta, "Last seen" yok; yazıyor DM'de ve room'da; Seen yalnız iki kişilik DM'de, kapatma ayarı yok.
2. Her space'in kendiliğinden bir `general` room'u olsun; herkes içinde, çıkılmaz, arşivlenmez (2.1).
3. Room'u space'in her üyesi açsın. Adını, konusunu ve arşivi açan kişi ve space'in Manager'ları değiştirsin. Private room'a üyelerden biri eklesin (2.1).
4. Room adı yazıldığı gibi kalsın, en çok 40 karakter olsun (2.1).
5. Grup DM en çok 9 kişi olsun, sonradan kişi eklenmesin (2.2).
6. DM'den çıkılmasın, Hide ile gizlensin (2.2).
7. Silinen mesajın yerinde "This message was deleted." kalsın. Space Manager'ları room'larda başkasının mesajını silebilsin (3.2).
8. `@room` olsun; 26 Kasım'da `@here` ve `@everyone` da eklendi, üçü de herkese gider; ajanlar anılmasın (3.5).
9. Tepki: altı hızlı tepki ve aramalı tam liste; tepki bildirim vermesin (3.6).
10. Çip: kart, görev ve kayıt kimlikle, diğerleri yolla dursun. To task ve To card herhangi bir space'e gitsin (3.7).
11. Forward en çok 5 konuşmaya, yalnız aynı sunucuda olsun (3.4).
12. Sınırlar 11.8'deki gibi olsun.
13. Bildirim: başka cihazda kullanılırken 60 saniye beklesin; Off sayıya girmesin; varsayılanlar değiştirilmesin, seçim konuşma başına olsun (6).
14. Settings'te yeni Notifications bölümü ve "Send a test notification" olsun (6.6).
15. Mesajlar Ctrl+K'da hem Messages sekmesinde hem All'da çıksın (7).
16. Ajan ek gönderemesin; ajanın okuması okundu sayılmasın (9).
17. Export her konuşmada olsun. Sunucunun export'u private room'ları da alsın, DM'leri almasın (10).
18. Public room katılmadan okunabilsin (2.1).
19. Mesaj sabitleme ve kaydetme yok (1.4).

## 16. PLAN'da değişenler

24 Ekim'de, onayla birlikte:

- **3 Verilen kararlar:** "Mesajlaşma" satırı; Sync sağlayıcılarındaki aşama numaraları.
- **4. bölüm:** yeni "4.10 Mesajlaşma"; 4.1'de kenar çubuğunda Chat, 4.9'da tab bar'da Chat.
- **5.5:** sunucuda yaşayanlar arasında mesajlaşma; sohbetin "ayrı istemci yolu yok" kuralına istisna olduğu.
- **6 Aşamalar:** 19 Mesajlaşma. Dropbox, S3 ve GitHub 20, Google Drive 21, Mobil 22. Sonraya kalanlara bot ile sesli ve görüntülü arama.
- **7 Riskler:** native iOS'ta bildirim (6.7).
- **Roadmap:** faz 19, planın kartı ve dilim başına bir kart (ROA-243–250, 5. dilim ROA-252); bot ile sesli ve görüntülü arama Backlog'da "Sonra:" kartı (ROA-251).

## 17. Yazılırken: 1. dilim (Sunucu)

24 Ekim. Kodda: `apps/server/src/chat.ts` (konuşmalar, mesajlar, okundu, ekler, değişiklik akışı), `db.ts` (göç), `live.ts` (yazıyor ve çevrimiçi), `app.ts` (yollar), `server.ts`; testler `chat.test.ts` (23 test, sunucu 65). Push ve bildirim tabloları (`push_subscriptions`) 6. dilimle, arama tablosu (`messages_fts`) 7. dilimle gelir.

Kodda netleşenler:

- **Değişiklik akışı:** her yazma `meta` tablosundaki `chat_rev` sayacını bir artırır ve satıra yazar. `changes` her seferinde kişinin bütün konuşmalarını o anki haliyle verir (listede olmayan bırakılmıştır), mesajlardan yalnız imleçten sonra değişenleri, en çok 500'er. İmleçsiz istek yalnız konuşmaları verir; mesajlar sayfa sayfa gelir.
- **Görünmeyen konuşma yoktur:** private room ve DM'in dışındakine 404 döner, 403 değil; var olduğu da belli olmaz.
- **Public room'a katılmadan:** okunur; yazılmaz, tepki konmaz, bildirim seçimi yapılmaz (403), okunmamış sayılmaz.
- **Space'ten çıkarılan** o space'in room'larından da çıkar; davetle dönünce yalnız `general`'a döner, eski private room'larına değil. Sunucudan çıkarılan için de öyle.
- **DM'de biri sunucudan çıkınca:** iki kişilik DM okunur, yazılmaz (410 `gone`). Grup DM'de en az bir kişi kaldıkça yazılır.
- **Forward:** gövdeyi ve ekleri kaynak mesajdan sunucu alır; "Add a message" uygulamanın ayrıca gönderdiği bir mesajdır. Forward edilen mesaj düzenlenmez (409 `forwarded`).
- **Ajanın mesajı:** sahibi siler, düzenleyemez; düzenlemek mesajı yazanın işidir.
- **Ekler:** dosya önce `POST /chat/files` ile gider, sonra mesaja hash'iyle eklenir. Bir hash'i yalnız onu yükleyen ya da onu taşıyan bir mesajı gören ekler; böylece başka bir space'teki dosyanın hash'ini bilen onu sohbetten alamaz. Yükleyen, mesaja eklemeden önce de dosyasını alır. Mesaj silinince dosya artık verilmez.
- **`general`'ın adı:** space'te zaten `general` adında bir room varsa (sonradan açılmış, eskisinin adı değiştirilmiş) yenisi `general room` adını alır.
- **Çevrimiçi:** uygulama canlı kanaldan `{ type: "active", active, viewing }` der; kişinin bir cihazı kullanılıyorsa kişi çevrimiçidir. Haber, kişiyle bir space'i paylaşanlara gider; bağlanan cihaz o an çevrimiçi olanları alır. "Kullanılıyor" demeyi (pencere önde, son 5 dakikada dokunulmuş) uygulama yapar (2. dilim).
- **Yazıyor:** aynı kişi aynı konuşmada 2,5 saniyede en çok bir kez duyurulur; kaydedilmez.
- **Uygulamanın eski sürümleri** canlı kanalın yeni olaylarını tanımaz ve yok sayar; sync bugünkü gibi çalışır.


## 18. Yazılırken: 2. dilim (Masaüstü ve web, konuşma)

24 Ekim. Kodda: core'da `packages/core/src/sync/chat.ts` (`ChatClient`, mention linki, düz metin, aynı yüzün altında akan mesajlar, değişikliklerin önbelleğe işlenmesi; 6 test) ve canlı kanal istemcisinin olayları geçirmesi ve söylemesi (`ServerLive` `onEvent` ve `send`); editörde `message.ts` (mesajın HTML'i; 3 test); web'de `chatStore.ts` (sunucu başına konuşmalar ve mesajlar, önbellek, kuyruk, yazıyor, çevrimiçi, taslak), `Chat.tsx` (sekme, liste, konuşma, mesaj, yazma kutusu), `Sidebar.tsx` (Chat satırı), `App.tsx`, `items.ts`, `Icon.tsx`, stiller ve metinler. Sunucu konuşmada space'in adını da verir (`spaceName`). Tarayıcıda yerel sunucuda iki kişiyle denendi: mesaj, alıntılı cevap, mention, tepki, düzenleme, silme, New çizgisi, yazıyor, Active, Seen, taslak, sunucu kapalıyken yazılan mesajın sonradan gitmesi.

Kodda netleşenler:

- **Ayrı canlı bağlantı:** Chat sunucuya sync'inkinden ayrı bir canlı bağlantı açar; sync'in koduna dokunulmaz. Kullanılıyor bilgisini yalnız Chat'in bağlantısı söyler.
- **Önbellek:** IndexedDB'de sunucu başına bir kayıt: konuşmalar, konuşma başına son 500 mesaj, imleç ve gönderilmeyi bekleyenler; değişince bir saniye içinde yazılır.
- **Kuyruk:** mesaj yazıldığı anda konuşmada soluk görünür; 2 saniyede gitmezse altında "Sending" çıkar (hemen çıkınca satır gelip gidiyor, konuşma zıplıyordu). Sunucuya ulaşılamıyorsa canlı bağlantı geri gelince sırayla gider; sunucu reddederse "Not sent", yanında Retry ve Delete.
- **Okundu:** konuşma ekranda, pencere önde ve en alttayken okunmuş sayılır; konuşmaya tıklamak, bir tuşa basmak ya da pencereye dönmek de okutur.
- **New çizgisi** konuşma açıldığı andaki ilk okunmamışın üstünde durur, konuşma açık kaldıkça kalır.
- **Kullanılıyor:** pencere görünür, önde ve son 5 dakikada dokunulmuşsa. Uygulama bunu değişince ve 30 saniyede bir söyler.
- **Yazma kutusu:** Enter gönderir, kod bloğunda alt satıra geçer. Aa satırı: kalın, italik, üstü çizili, kod, liste, alıntı, kod bloğu. @ ve emoji düğmeleri. + (ekler) ve mikrofon 3. dilimde.
- **Emoji:** altı hızlı tepki; tam liste `emojibase-data` (MIT) ile, ilk açılışta yüklenir (ayrı parça, sıkıştırılmış 83 KB), adı ve etiketleriyle aranır. Yazma kutusundaki emoji düğmesi aynı listeyi açar.
- **Silmek sorar:** "Delete this message?" penceresi; mesaj herkes için silinir.
- **Alıntı:** cevaplanan mesaj ekrandaysa alıntı onun şimdiki halini gösterir, düzenlenmiş ya da silinmiş.
- **Bu dilimde mesajın menüsü:** Edit, Copy text, Delete. Copy link, To task, To card ve Forward 3. dilimle gelir. Başlıktaki arama 7., zil 6., Info 4. dilimle; listedeki arama kutusu 7., başlıkların +'sı 4. dilimle.
- **Dar Chat:** Chat'in kendi genişliği 600 pikselin altındaysa liste ve konuşma sırayla görünür. Pencere değil Chat ölçülür, çünkü kenar çubuğu açıkken 800 piksellik pencerede de konuşma sıkışıyordu.
- **Saat** cihazın dilinin biçiminde, başında sıfır olmadan: 3:30 PM, 15:30.
- **Telefonda** Chat bu dilimde yoktur (5. dilim).
- **Çevrimdışı açılış** (24 Ekim, sonradan): uygulama açılırken sunucuya ulaşamazsa Chat, cihazda o sunucudan tutulanla açılır (konuşmalar, son mesajlar, en büyük dosya ve bildirim bilgisi de tutulur); yazılan Sending olarak bekler. Canlı kanal sunucuya ulaşınca sunucunun durumu yeniden sorulur ve iş kaldığı yerden sürer; sunucunun artık mesajlaşması yoksa ya da hesap değiştiyse o sunucunun Chat'i kapanır. Cihazda hiçbir şey tutulmuyorsa Chat görünmez; sunucu dakikada bir ve cihaz yeniden internete bağlanınca denenir. Cihazdaki depo beş saniyede açılmazsa (tarayıcıda takılabiliyor) o seferlik hiçbir şey tutulmamış sayılır. Sunucu bağlantısı hiç yoksa Chat zaten yoktur.

## 19. Yazılırken: 3. dilim (Ekler ve bağ)

24 Ekim. Kodda: core'da çip ve mesaj linkleri (`itemLink`, `parseItemLink`, `itemChip`, `chatLink`, `parseChatLink`; 2 test); editörde `message.ts` çipleri, mesaj linkini ve kod kutusunu çizer, `highlightCodeBlocks` kodu renklendirir (4 test); web'de `ChatParts.tsx` (ekler, ışık kutusu, video, ses oynatıcısı, dosya satırı, yükleme tepsisi, kayıt çubuğu, Forward penceresi), `chatMedia.ts` (ölçme, küçük resim, kaydedici), `chatStore.ts` (yükleme, dosyaların cihazda tutulması, forward), `Chat.tsx`, `App.tsx` (çip seçici, çiplerin açılması, To task, To card, mesaj linki), `Search.tsx`, `Sidebar.tsx`, `Icon.tsx`, stiller ve metinler. Sunucu `GET /server`'da `maxFileMb`'ı da verir. Tarayıcıda yerel sunucuda iki kişiyle denendi: resim, metin dosyası, ses, video ve ses kaydı gönderme; ışık kutusu; oynatıcı ve hız; Forward; kod bloğu, renk ve Copy; üç çip türü, sürükleyerek çip; çipin açılması ve cihazda olmayan space; To task, To card, Copy link ve linkten mesaja dönüş; 10 dosya sınırı.

Kodda netleşenler:

- **Resimler:** tek resim kendi oranında, en çok 360 × 260; telefonda Slack'teki gibi mesajın bütün genişliğinde, en çok 400 yüksekliğinde (daha uzun dikey resim kırpılmaz, daralır); iki ve dört resim 150 piksellik kareler; üçte ilki iki sütun boyunca; dörtten fazlasında dördüncünün üstünde "+3". Dar konuşmada ızgara küçülür. Işık kutusu sohbetin bütün resimlerini dolaşır (2 Ocak 2027'ye kadar yalnız mesajın): oklar, ok tuşları, Show in chat, Download, Esc.
- **Küçük resim:** 1280 pikselden büyük resmin (8 Kasım'a kadar 640; telefonda tek resim bütün genişliğe çıkınca bulanıktı) ve videonun ilk karesinin küçüğü ayrı bir dosya olarak yüklenir, mesajda onunla görünür; büyüğü tıklayınca iner. Video yarım saniyedeki karesiyle durur, tıklayınca yerinde oynar.
- **Ses oynatıcısı:** dalga çubukları kaydın sesinden değil, dosyanın özetinden çıkar: aynı kayıt her yerde aynı görünür, ama sesin gerçek dalgası değildir. Çubuklarda sürüklemek ve ok tuşları ileri geri götürür. Hız 1x, 1.5x, 2x.
- **Ses kaydı:** mikrofon düğmesi kaydı başlatır, kayıt çubuğu yazma kutusunun yerine geçer; Send klavyeyi alır, Esc vazgeçer. 15 dakikada durur, Send'i bekler. Dosyanın adı "Voice message 2026-10-24 16.26.webm". Mikrofon kullanılamazsa çubuk bunu söyler, Cancel ile kapanır.
- **Dosya satırı:** satıra tıklamak tarayıcıda PDF'i ve metni yeni sekmede açar; masaüstünde ve öbür türlerde kaydeder. Sağdaki düğme her zaman kaydeder.
- **Yükleme:** dosya eklenince hemen yüklenir, tepside ilerlemesiyle durur. Yüklenirken Send kapalıdır. Yüklenemeyen kırmızı kalır ve mesajla gitmez; × ile çıkar. Sunucunun sınırını aşan hiç eklenmez, "Larger than this server takes (1 GB)." der; 10'dan fazlası "A message takes 10 files at most." der.
- **Dosya bırakmak:** yazma kutusuna ve konuşmanın her yerine bırakılır, yapıştırılır; masaüstünde Explorer'dan kopyalanan dosya da notlardaki gibi gelir.
- **Kod bloğu:** + menüsündeki Code block ve Aa'daki düğme açar; dili, notlardaki gibi açılış satırına yazılır. Elle yazılan ``` editörün kuralıyla yazıldığı gibi kalır, kod bloğu açmaz. Copy önce kopyalama komutunu dener, olmazsa pano API'sini.
- **Forward:** üstüne gelince çıkan düğmelerde, Reply'dan sonra. Listede katılınan room'lar ve DM'ler, arşivli olmayan; herkesin gittiği DM yok. Yazılan not önce kendi mesajı olarak gider. Bitince "Forwarded" ya da "Forwarded to 2 conversations".
- **Copy link:** 8 Kasım 2026'da kaldırıldı (gereksizdi). Mesajın linki To task ve To card'ın açıklamasında kalır.
- **To task ve To card:** başlık mesajın ilk satırı (en çok 200 karakter), açıklama mesajın metni ve altında mesaja giden link. Pencere nottakidir, "Links back to #dev · Mert Kaya" der; görev için Inbox, kart için sıradaki ilk pano seçili gelir. Mesajın dosyaları göreve kopyalanmaz, link mesaja götürür. Görev satırındaki açıklama önizlemesi linkleri yalnız yazısıyla gösterir; bu, mesajdan gelen link için değil bütün linkler için geçerli (kullanıcı onayladı).
- **Çip eklemek:** + › Note, task or card… arama penceresini "Find a note, task or card to put in the message" ile açar; yalnız o sunucudaki space'lerin notları, listeleri, görevleri, panoları, kartları, koleksiyonları ve kayıtları çıkar. Kenar çubuğundan not, liste, pano ve koleksiyon sürüklenir; klasör ya da başka yerdeki şey "Only what is in this server’s spaces goes in its messages." der. Çipin yeri arama satırındaki yerin son iki parçasıdır: kartta pano ve sütun, görevde space ve liste.
- **Çipin durumu:** dört tane. Açılır; "Not on this device": space'in üyesisin ama space bu cihazda değil, tıklayınca "Acme is not on this device. Add it in Settings › Spaces to open this." der (tasarımda yoktu, yazılırken eklendi; yoksa üye olan kişi "No access" görüyordu); "No access"; "Moved or deleted". Soluk çip kesik çizgilidir.
- **Mesaj linki:** notta ve açıklamada, öbür linkler gibi Ctrl+tıklayınca açılır; Chat o konuşmada mesaja kayar ve onu bir an işaretler. Kişinin görmediği konuşmaysa "That message is not there for you." der. Telefonda Chat 5. dilimle gelir; o zamana kadar telefonda mesaj linki bir şey açmaz.

## 20. Yazılırken: 4. dilim (Room'lar)

24 Ekim. Kodda: sunucuda `chat.ts` (kimin yönettiği, Info'nun dosyaları ve linkleri, konuşmanın export'u), `export.ts` (zip'i bir akışa da yazmak), `app.ts` (`GET /chat/:id/shared`, `GET /chat/:id/export`); 4 test (sunucu 69). Core'da `ChatInfo.manage`, `ChatClient.shared` ve `export`. Web'de `ChatRooms.tsx` (New room, Browse rooms, New message, Info), `ChatFaces.tsx` (yüz, konuşmanın adı ve başındaki işaret; `Chat.tsx`'ten taşındı), `chatStore.ts` (room işleri), `Chat.tsx` (listenin başlıkları, katılmadan okunan room, Info ve Join), `ChatParts.tsx` (ışık kutusunda Show in chat), `Icon.tsx`, stiller ve metinler. Tarayıcıda yerel sunucuda iki kişiyle denendi: public ve private room açmak, kişi seçmek, Browse rooms, katılmadan okuyup Join, Info'nun bütün sekmeleri, konuyu değiştirmek, bildirim seçimi, Export'un zip'i, private room'dan ayrılmak ve Add people…, arşivlemek ve geri açmak, DM'i gizleyip New message ile geri açmak.

Kodda netleşenler:

- **Listenin başlıkları:** space başlığının + düğmesi New room… ve Browse rooms… menüsünü açar; Direct başlığınınki doğrudan New message'ı açar. Direct başlığı DM yokken de durur, yoksa ilk DM açılamazdı.
- **Kim yönetir:** konuşmada `manage` gelir: room'u açan ve space'in Manager'ları (sunucunun sahibi ve adminleri dahil). Settings'te ad, konu ve public ya da private yalnız onlarda değişir, öbürlerinde okunur; Archive room ve private room'un People'ındaki Remove da yalnız onlarda görünür.
- **New room:** space (birden çoksa), ad (# ile, en çok 40 karakter), konu, Public ya da Private ve People. 8 Kasım 2026'da public'ten kalkan People 1 Ocak 2027'de geri geldi (34. bölüm). Ad alınmışsa alanın altında "Acme already has a room by this name." Açılan room hemen açılır.
- **Kişi seçici:** ada göre bulur, seçilen çip olur; Backspace sonuncuyu çıkarır. New message'da en çok 8 kişi (sen dahil 9).
- **Browse rooms:** space seçimi, arama, room'lar adıyla, konusuyla ve private'ta kişi sayısıyla; katılınanlarda "Joined", öbür public'lerde Join. Arşivliler altta Archived başlığında. Satıra tıklamak room'u açar.
- **Katılmadan okumak:** listede yalnız açıkken, italik durur. Yazma kutusunun yerinde "You are reading #design." ve Join. Okundu sayılmaz. Başka konuşma açılınca bırakılır.
- **New message:** tek kişiyle o kişinin DM'i, birden çok kişiyle grup DM; zaten varsa (gizli de olsa) o açılır. Altında: "Pick more than one for a group." ya da birden çok seçilince "No one is added to a group later; a private room takes more people."
- **Info:** başlıktaki ⓘ ve kişi sayısı açar; room'da Settings (ilk sekme), People, Media, Files, Voice, Links; DM'de Settings yoktur. Dosyalar ve linkler sunucudan gelir (`GET /chat/:id/shared`): silinmemiş mesajlarınkiler, en yeni üstte, her birinden en çok 500. Media aylara göre ızgaradır; resim büyük açılır ve "Show in chat" ile mesajına gider, video mesajına gider. Files ve Voice satırlarında, Links'te kimin ve ne zaman paylaştığı yazar; ona tıklamak mesaja gider.
- **Bildirim seçimi:** Info'nun altında All, Mentions, Off (taslaktaki gibi). Zil düğmesi ve bildirimlerin kendisi 6. dilimde.
- **Export…:** zip, her ay bir `2026-10.md`: başta `# #general · October 2026` ve konu, gün başlıkları (`## Saturday, October 24, 2026`), her mesaj `**Mert** 13:05` satırı ve gövdesi; cevap alıntıyla, forward "Forwarded from" satırıyla, silinen "*This message was deleted.*" ile, düzenlenen "(edited)" ile. Mention `@Ad` olur; çip ve mesaj linki yalnız yazısıyla kalır. Ekler `_attachments/`'te, özetin ilk 8 harfi ve adıyla, linkli; resim `![]` ile. Günler ve saatler kişinin cihazının saat diliminde (`?tz=`). Zip, sunucuda dosyalar okundukça gönderilir, belleğe toplanmaz.
- **Leave room:** private room'da önce sorar ("Leave #founders?"), public'te sormaz; general'da ve DM'de yoktur. DM'de yerinde Hide vardır.
- **Remove:** (7 Kasım 2026'da eklendi) private room'un People'ında, room'u açanda ve space'in Manager'larında: bilgisayarda satırın üstüne gelince sağda Remove, telefonda kişiye dokununca alttan "Remove from #founders". Önce sorar: "Remove Mert Kaya from #founders?", "They will no longer see it. Anyone in it can add them back." Kişinin kendisinde yoktur, onun için Leave room var. Public room'da yoktur, çünkü herkes yeniden katılır; general'da, DM'de ve arşivli room'da da yoktur. Çıkarılanın listesinden room düşer, bildirimleri kesilir; bilgisayarda açıksa başka konuşma gösterilir, telefonda açıksa listeye döner.
- **Profil resmi:** (7 Kasım 2026'da eklendi) Settings › Profile'ın başında yuvarlak resim ya da baş harf. Bilgisayarda yanında Add picture… / Change picture… ve Remove picture; telefonda Kişiler gibi ortada büyük yuvarlak, dokununca Photo library, Camera, Remove picture. Seçilen resmin ortasından kare alınır, 256×256 JPEG olur (her tarayıcı yazabildiği için; iPhone WebP yazamıyor). Üç yerde tutulur: kişisel space'te `.scrawl/picture.jpg` (bütün cihazlar), her ortak space'te `.scrawl/people/<id>.jpg` ve `people.json`'da `picture` (özeti; OneDrive'da paylaşanlar da görür), her sunucuda hesabın resmi (`PUT/DELETE /me/picture`, `GET /people/:id/picture` yalnız space ya da konuşma paylaşana; Chat'teki kişide ve space üyelerinde `picture` özeti). Harf çizilen her yüz resmi gösterir: Chat, görev ve kart atananları, kişi seçicileri, etkinlik, Settings'teki kişiler; ajanlar ve koleksiyonun kişi alanı (yalnız ad tutar) harfte kalır. Profile'da ad ve e-posta alandan çıkınca ya da Return ile kaydedilir, Save yok.
- **Settings:** (7 Kasım 2026'da About'tan döndü) Info'nun ilk sekmesi, telefonda ilk satırı. Ad, konu ve New room'daki Public / Private seçimi; altında açan ve ne zaman. Konu 3 satırlık bir textarea'dır, New room'da da; en çok 250 karakter, uzunu içinde kayar. Return alt satıra geçer, alandan çıkınca kaydedilir; başlıkta tek satır görünür. Public / Private değişince önce sorar: "Make #founders private?" "Only the 2 people in it will see it and its messages. Others in Acme can no longer find it; someone in it has to add them." ya da "Make #founders public?" "Anyone in Acme can find it, join and read all its messages, past ones too." İçindekiler içinde kalır; private'a geçince katılmadan okuyanlar artık göremez. General'da seçim yoktur; yönetmeyenlerde seçim görünür ama değişmez.
- **Archive room:** önce sorar. Arşivlenen room listeden kalkar ama arşivleyende açık kalır, okunur, yazılmaz. Arşivli room'un Info'sunda Unarchive room vardır (tasarımda yoktu; yanlışlıkla arşivleneni geri almak için eklendi), Settings'te ne zaman arşivlendiği yazar.
- **Grup DM** yerelde üç kişi olmadığı için tarayıcıda denenmedi; sunucusu 1. dilimin testlerinde.

## 21. Yazılırken: 5. dilim (Telefon)

24 Ekim. Kodda: `PhoneChat.tsx` (liste, konuşma sayfası, Info sayfası ve bölümleri), `Phone.tsx` (beşinci sekme, sayfalar, + ve rozet), `Chat.tsx` (konuşmanın telefon kipi: üst çubuk, basılı tutma, sağa çekerek cevap, telefonun yazma kutusu, basılı tutarak ses kaydı), `ChatRooms.tsx` (Info'nun işleri `useChatInfo` ve `InfoBody` olarak bilgisayar penceresiyle telefon sayfasında ortak), `ChatParts.tsx` (kayıt çubuğu başlamış bir kaydı da alır), `App.tsx`, `phone.css` ve metinler. Tarayıcıda telefon boyutunda (Android kimliğiyle) iki kişiyle denendi: liste, konuşma, basılı tutup tepki, sağa çekip cevap, Send, + menüsü, basılı tutarak kayıt (bırakınca gider, sola çekince vazgeçer, yukarı çekince kilitlenir, kısa dokunuş uyarır), Info ve bölümleri, bölümden mesaja dönüş, FAB, Browse rooms ve Forward sheet'leri, mesajın içindeki mesaj linki, sekmedeki rozet.

Kodda netleşenler:

- **Sekme:** sunucu Chat veriyorsa Chat, Settings'ten önceki sekmedir (8 Kasım'dan beri Search, Browse, Today, Chat, Settings); rozeti bildirim veren okunmamışların sayısıdır (99'dan sonra 99+). Bilgisayarda açılmış Chat sekmesi telefonda Recent'te öğe olarak görünmez.
- **Liste:** önce her space'in room'ları ada göre, sonra Direct (en yeni üstte), arşivliler ve gizliler yok. Satırda son mesaj: "Kaan: …", kendininki "You: …", iki kişilik DM'de yalnız metin, taslak varsa "Draft: …" (vurgulu). Dosya için "Photo", "Video", "Voice message · 0:14" ya da dosyanın adı. Saat bugünse saat, bu hafta gün kısaltması, öncesi tarih. Bildirim veren okunmamış varsa sayı rozeti, Off'ta zil işareti.
- **+ (FAB):** listede New message, New room, Browse rooms (birden çok sunucuda her biri sunucusuyla). Tasarımda New message ve New room vardı; telefonda public room'a katılmanın başka yolu olmadığı için Browse rooms da eklendi. Pencereler telefonda sheet olarak açılır.
- **Konuşma sayfası:** altında tab bar yoktur; yazma kutusu oradadır. Üst çubukta geri, ortada ad ve kişi sayısı (DM'de Active), sağda ⓘ; ada dokunmak da Info'yu açar.
- **Basılı tutmak:** mesaj 450 ms sonra öne çıkar, cihaz titreşimi destekliyorsa kısa titrer. Üstte altı tepki ve + (tam liste), altta Reply, Forward, Copy message, Copy message as Markdown, To task, To card, (kendininkinde) Edit ve Delete. Parmağı kaldırınca gelen dokunuş altındakini açmaz. Mesajlarda yazı seçilmez; kopyalamak Copy message'la.
- **Sağa çekmek:** 56 pikselden sonra bırakınca cevaplar; çekilirken solda cevap oku belirir. Yukarı aşağı kaydırma çekmeyi bırakır.
- **Yazma kutusu:** solda + (Photo library, Camera, File…; iPhone'da iPhone'un kendi menüsü), ortada yazı, sağda yazı ya da ek varken Send, yokken mikrofon. Return alt satıra geçer. Mention listesi bilgisayardaki gibi; Aa, @ ve emoji düğmeleri yoktur (klavyede var). Not, görev ve kart çipi telefonda eklenmez (+ menüsü tasarımdaki gibi).
- **Basılı tutarak ses kaydı:** kırmızı nokta, süre, "Slide to cancel" ve parmağın altında büyük mikrofon; üstte kilit. 110 piksel sola çekmek vazgeçer, 80 piksel yukarı çekmek kilitler ve bilgisayardaki kayıt çubuğu (Cancel, Send) açılır; bırakınca gider. 0,6 saniyeden kısa dokunuş göndermez, "Hold to record a voice message" der.
- **Info sayfası:** taslaktaki gibi; room'da ilk satır Settings, sonra Notifications ve People. People, Settings, Media (See all), Files, Voice ve Links birer sayfa açar; bölümlerde kimin ne zaman paylaştığına dokunmak konuşmaya, o mesaja döner. Leave room kırmızı ve en altta.
- **Mesaj linki:** bir notta ya da açıklamada Chat sekmesini o konuşmada, mesajda açar; bir mesajın içindeki mesaj linki yeni konuşmayı öncekinin üstüne açar.
- **Denenmeyen:** öykünmede Return tuşu Android kimliği yüzünden editöre ulaşmadı (CodeMirror Enter'ı orada klavyenin kendi girişinden alır); gerçek telefonda denenecek. Gerçek mikrofon, kamera ve dokunmatik hareketler iPhone'da denenecek.

## 22. Yazılırken: 6. dilim (Bildirimler)

24 Ekim. Kodda: sunucuda `push.ts` (VAPID anahtarı, abonelik, karar, gönderme), `chat.ts` (kime gider `alertsFor`, ne der `pushContent`), `live.ts` (`isDeviceActive`), `db.ts` (`push_subscriptions`), `app.ts` (`/push/key`, `/push/subscriptions`, `/push/test`), `web-push` paketi; webde `public/push-sw.js`, `notify.ts`, `Settings.tsx` (Notifications), `ChatParts.tsx` (zil ve şerit), `chatStore.ts`, `App.tsx`; masaüstünde `alerts.rs` (bildirimi gösterip kaldıran komutlar), `windows` paketi ve simgedeki sayının izinleri. 4 sunucu testi (73).

Tarayıcıda denendi: zil (All, Mentions, Off; ok tuşları, Escape), Settings › Notifications (tarayıcı engellemiş, izin sorulmamış, iPhone'da Safari sekmesi; telefon sayfası da), şerit (masaüstü listesi, telefon, iPhone metni, ×), Turn on'un başarısız olduğu yol, uygulamanın istemcisiyle sunucunun push uçları (anahtar, abonelik, test, silme), bildirime tıklamak (açık uygulamaya gelen mesaj ve kapalıyken açılan `?chat=` adresi), masaüstünün kararını veren kanca (yeni mesajda bir kez, sayılar geldikten sonra; tepkide hiç).

Kodda netleşenler:

- **Her sunucuya bir service worker:** tarayıcı bir service worker kaydına tek push aboneliği verir, abonelik de tek sunucunun anahtarına bağlıdır. Birden çok sunucuda (2.3) her biri bildirim gönderebilsin diye her sunucunun `/push/<sunucu>/` altında kendi küçük worker'ı (`push-sw.js`) var; uygulamanın kendi worker'ı (`sw.js`) push'a karışmaz. Bu worker geliştirmede de çalışır.
- **Gönderilen:** 11.4'tekilere `server` ve `count` eklendi. `count` o konuşmada okunmamış ve bildirim verenlerin sayısıdır; bildirimin altındaki "3 new messages" ondan yazılır (6.4). Sunucunun yazdıkları (Photo, Voice message…) ve worker'ın "new messages"ı İngilizce; uygulama başka dil alınca bunlar da çevrilecek.
- **Masaüstünün kararı uygulamada:** canlı kanaldan gelen yeni mesaj (konuşmanın son sırasından sonraki; düzenleme ve tepki değil) sayılar geldikten sonra bakılır: kişinin o konuşmada bildirim veren okunmamışı varsa, mesaj okunmamışsa, konuşma ekranda ve pencere önde değilse bildirim olur. Kişi başka cihazında kullanıyorsa 60 saniye bekler; bu arada okunursa gösterilmez (6.3). Başka cihazın ekranında açık konuşmayı masaüstü bilmez; orada okununca masaüstündeki bildirim kalkar.
- **Windows'ta bildirim kendimizin:** Tauri'nin bildirim eklentisi Windows'ta bildirime etiket koyamıyor ve gösterileni kaldıramıyor. Konuşma başına tek bildirim (6.4) ve okununca kalkması (6.3) için Windows'ta bildirimi `windows` paketinin toast API'siyle kendimiz gösteriyoruz: etiketi konuşma, grubu sunucu; aynı konuşmanın yenisi eskisinin yerine geçer, okununca kalkar. macOS ve Linux'ta eklenti kullanılır; orada bildirimler toplanmaz ve okununca kalkmaz. Kurulmamış (geliştirilen) uygulamada Windows bildirimi eklentinin yaptığı gibi PowerShell'in adıyla gösterir, kurulu uygulamada Scrawl'ın adıyla.
- **Sayı simgede:** Windows'ta görev çubuğundaki simgenin üstünde kırmızı daire içinde sayı (99'dan sonra 99+), macOS'ta Dock'ta. Web'de ve ana ekrana eklenmiş uygulamada `setAppBadge`: push gelince worker, uygulama açıkken uygulama yazar.
- **Okunanlar kalkar:** masaüstünde (Windows) okunduğu anda; telefonda ve tarayıcıda Scrawl açık ve görünürken okunmuş konuşmaların bildirimleri kapanır.
- **Settings › Notifications:** Chat'i olan bir sunucuya bağlıyken görünür; bildirim yalnız oradan gelir. Masaüstünde "On this computer" altında Show notifications (varsayılan açık; Windows izin istemez). macOS izni ilk bildirimde kendi sorar, soru cevapsız kapatılırsa da hayır sayar: izin kapalıysa kutunun altında bunu yazar, testin yerinde Scrawl'ın sayfasını açan Open System Settings durur; pencereye dönünce yeniden bakılır. Bildirim Scrawl öndeyken de çıkar, Windows'taki gibi Mac'te de; yalnız ekranda açık olan konuşmanınki çıkmaz. Web'de ve telefonda "Notifications on this device" (varsayılan kapalı; açınca tarayıcı kendi penceresiyle sorar). Tasarımdaki "yanında Turn on" ayrı düğme olmadı: kutuyu işaretlemek Turn on'dur. Tarayıcı engellemişse kutu kapalı ve altında nasıl açılacağı yazar; iPhone'da Safari sekmesindeyse Home Screen'e ekleme anlatılır. Send a test notification bildirim açıkken çalışır, sonucu yanında yazar: masaüstünde uygulama gösterir, web'de sunucu push'la gönderir. Telefonda zil yok, "In each conversation" notu Info sayfasındaki Notifications satırını söyler.
- **Zil:** konuşmanın başlığında, ⓘ'nin solunda, katılınmış konuşmalarda. "Notify me about" altında All messages, Mentions, Off ve ne demek oldukları: room'da "Every new message in #dev.", "When someone writes @Kaan or @room.", "Nothing, and #dev is shown faint."; DM'de "Every new message here." ve "When someone writes @Kaan.". Seçili olan işaretli; ok tuşları ve Escape çalışır; Off'ta zilin üstü çizili.
- **Şerit:** bu cihazda bildirim kapalıysa Chat listesinin üstünde "Get notified of new messages." ile Turn on ve ×; × bu cihazda bir daha göstermez. Turn on başarısız olursa şerit bunu söyler. Tarayıcı engellemişse şerit çıkmaz, çünkü Turn on işe yaramaz; Settings anlatır. iPhone'da ve iPad'de Safari sekmesinde "Add Scrawl to your Home Screen to get notifications", Turn on yerine Show me ve ×; Show me Add to Home Screen'in üç adımını açar.
- **Bildirime tıklamak:** açık Scrawl öne gelir, Chat o mesajda açılır; kapalıysa `/?chat=<link>` adresiyle açılır ve adres hemen temizlenir. Bir mesajda açılan konuşma, açılışta yeni mesajlar gelince sona atlıyordu; artık mesajda kalır.
- **Denenmeyen:** Claude'un tarayıcısı bildirim iznini kendiliğinden reddediyor. Gerçek push (abonelik, bildirimin gelmesi, konuşma başına toplanması, tıklama, simgedeki sayı) Chrome'da, Android'de ve iPhone'da (Home Screen) denenecek. Masaüstü bildirimi (Windows bildirimi, tıklama, okununca kalkma, görev çubuğundaki sayı) masaüstü uygulamasında denenecek; Rust derleniyor ve clippy temiz, ama uygulama çalıştırılmadı. Action Center'a düşmüş bildirime tıklamanın Chat'i açıp açmadığı da orada görülecek.

## 23. Yazılırken: 7. dilim (Arama)

24 Ekim. Kodda: sunucuda `chat.ts` (`search`, `index`, `indexMessages`), `db.ts` (`messages_fts`), `app.ts` (`GET /chat/search`), `server.ts`; core'da `ChatClient.search` ve `markedText`; webde `messageSearch.ts` (sunucularda arayan kanca, sonucun satırı), `ChatSearch.tsx` (sonuçlar, filtre çipleri, telefonun arama sayfası), `Chat.tsx` (listenin kutusu, başlıktaki büyüteç), `Search.tsx` (Messages sekmesi), `Phone.tsx`, `PhoneChat.tsx`, `App.tsx`. 5 sunucu testi (78), 1 core testi (561).

Tarayıcıda denendi: listenin kutusuyla arama, sonuç sayısı, From, In, Has (Photos, Files, Voice, Code, Links), Date, ok tuşları ve Enter, Escape, ×, sonuçtan konuşmayı mesajda açmak, başlıktaki büyüteç, dar pencere; Ctrl+K'da All ve Messages, mesajı açmak; telefonda Chat sayfasının kutusu, arama sayfası ve filtreleri, sonuçtan konuşma, Search sekmesinde Messages. Eski mesajların bir kez dizine girmesi.

Kodda netleşenler:

- **Dizin:** `messages_fts` FTS5, içeriksiz ve `contentless_delete = 1`: düzenlenen mesajın eski kelimeleri ve silinen mesajın satırı ancak böyle silinir (11.6'da yalnız `content=''` vardı). Satırda gövdenin markdown'sız hali ve dosya adları, core'un `fold`'undan geçmiş olarak. Arama gelmeden yazılmış mesajlar sunucu ilk açıldığında bir kez dizine girer.
- **Neye göre arar:** her kelime kelimenin başından, hepsi birden (`"kelime"*` VE). Yalnız işaretten oluşan kelime (`#`, `-`) aranmaz; `#dev` "dev" diye aranır. Mention'da kişinin adı, çipte ve linkte yazısı aranır; linkin adresi aranmaz, düz yazılmış adres aranır.
- **Ne zaman arar:** bir kelime yazılınca ya da From veya Has seçilince. Yalnız In ya da Date seçiliyken aramaz, ne yazılacağını söyler ("Type the words of a message in #dev.").
- **Nerede arar:** kişinin içinde olduğu konuşmalar: room'lar, DM'ler, arşivlenmiş room'lar ve gizlenmiş DM'ler. In, kişinin katılmadan gördüğü bir public room'u da gösterebilir (başlıktaki büyüteçten). Arşivli room'daki ya da gizli DM'deki sonuç açılınca konuşma, Browse rooms'tan açılan room gibi okunur.
- **Filtreler:** From konuşmalardaki kişiler; In konuşmalar (önce room'lar, sonra DM'ler; birden çok space varsa room'un yanında space'in adı, birden çok sunucuda sunucunun adı); Has tek seçim: Photos fotoğraf ve videodur, Files öbür dosyalar, Voice ses kaydı, Code kod bloğu ya da kod işaretli kelime, Links http(s) adresi; Date: Today (bugünün başından), Last 7 days, Last 30 days. Seçilen çip vurgulanır; menünün ilk satırı (Anyone, Anywhere, Anything, Any time) filtreyi kaldırır.
- **Sonuçlar:** en yeni üstte, sayfa başına 30; aşağı kaydırınca sıradaki sayfa gelir, daha varsa sayı "30+ results" der. Birden çok sunucu varsa her birinin sayfası gelir ve zamana göre birleşir.
- **Bilgisayarda:** listenin üstündeki kutuya yazınca sonuçlar konuşmanın yerinde açılır; ok tuşları satır seçer, Enter açar. Escape önce sonuçları kapatır, sonra yazılanı siler; × ikisini birden yapar. Sonuçtan açılan mesaj işaretlenir ve kelimeler kutuda kalır; kutuya dönünce sonuçlar yeniden açılır. Başlıktaki büyüteç zilin solundadır; aramayı In o konuşma seçili açar, kutuda "Search #dev" yazar. Liste sığmayan dar pencerede kutu sonuçların üstüne geçer, geri oku listeye döner.
- **Ctrl+K:** Messages en sondaki sekmedir; All'da diğer sonuçların altında en çok beş mesaj ve "More in Messages" vardır. Satırda üstte space ve room (DM'de Direct ve kişi), yazan, zaman, "Message" ve kelimeleri işaretli metin. Mesaja çip seçilen pencerede Messages yoktur.
- **Telefonda:** Chat sayfasının üstünde "Search messages" kutusu, dokununca kendi sayfası açılır: kutu, yana kayan filtre çipleri (menüleri sheet), sonuçlar. Sonuca dokunmak konuşmayı arama sayfasının üstünde açar, geri aramaya döner. Search sekmesindeki Messages Ctrl+K'daki gibidir; oradan açılan konuşma da aramanın üstünde açılır, geri aramaya döner (30 Aralık).
- **Denenmeyen:** çok sayıda mesajda hız; birden çok sunucuda sonuçların birlikte sıralanması (yerel ortamda tek sunucu var).

## 24. Yazılırken: 8. dilim (Ajan ve sunucunun export'u)

24 Ekim. Kodda: ajan paketinde `chat.ts` (`messages`, `send_message`, `@Ad`ı mention'a çeviren `withMentions`), `server.ts` (araçlar yalnız kapı sohbet verince), `guide.ts` (araç tablosunda iki satır ve Messages bölümü), `space.ts` (`Agent.chat`); sunucuda `agent.ts` (kapının sohbeti), `chat.ts` (`recent`, mesajda `agentName`, ajan yazınca okundu yerinin ilerlememesi, döküm `transcriptOf` olarak ayrıldı), `export.ts` (Chat klasörü); core'da `ChatMessage.agentName`; webde `Chat.tsx` ve `ChatFaces.tsx` (ajanın mesajı). 2 sunucu testi (80), 2 ajan testi (92).

Denendi: ajan /mcp üzerinden konuşmaları okunmamışlarıyla listeledi, bir room'un son mesajlarını kişinin saatiyle okudu, kelimeyle ve yazanla buldu, cevap yazdı (alıntılı, mention'lı), kişinin adıyla DM açıp yazdı; okumak hiçbir şeyi okundu yapmadı. `scrawl-server export` room'ları Chat klasörüne yazdı, private ve arşivli room'lar dahil, DM'ler hariç. Webde ajanın mesajı kare yüzle ve "Claude Code (Laptop) · Kaan Arslan" adıyla göründü.

Kodda netleşenler:

- **Araçlar yalnız sunucuda:** `messages` ve `send_message` sunucunun `/mcp`'sinde vardır (sunucuda 17 araç); bilgisayardaki `scrawl-mcp`'de yoktur (15). Rehberin araç tablosunda iki satır "On a Scrawl server" diye başlar.
- **`messages`:** hiçbir şey verilmezse konuşmalar: ad (`#dev`, private room'un adı, DM'de kişiler), tür, space, kişiler (room'da değil), okunmamış sayısı, son mesajın zamanı; arşivliler yok, en yeni üstte. `in` ile konuşmanın son mesajları (`limit`, varsayılan 30, en çok 100) ya da `since` gününden başlayanlar, eskiden yeniye; daha fazlası varsa `more` ne yapılacağını söyler. `query`, `from` ya da `has` ile arama, en yeni üstte, her sonuçta konuşmanın adı. Mesajda id, zaman (kişinin saat diliminde, `2026-10-24 14:05`), yazan (ajansa "Claude Code (Laptop) · Kaan"), Markdown metin, cevapladığı mesaj, forward'un nereden geldiği, eklerin adı, türü ve boyutu, tepkiler ("👍 2"), düzenlendi ve silindi.
- **Konuşmayı adlandırmak:** id, room'un adı (`#dev` ya da `dev`), DM'in listedeki adı ya da iki kişilik DM'de kişinin tam adı veya ilk adı. Aynı ad birden çok space'te varsa (`general`) araç yazmaz, adayları space'leriyle verir; `space` ile seçilir. Ajan katılmadığı public room'u okumaz; arşivli room'u `in` ile okuyamaz (listede yok).
- **`send_message`:** `to` bir room ya da bir kişi; kişiyle DM yoksa açılır. `@Ad Soyad`, tek kişide geçen ilk ad ve room'da `@room`, `@here`, `@everyone` mention'a çevrilir; yazılmış mention'a, adrese ve kelimenin içindeki ada dokunulmaz. Arşivli room'a yazılmaz. Mesaj ajanın kimliğiyle gider ve ajan o space'in kişilerine yazılır (diğer araçlar gibi).
- **Ajan yazınca okundu ilerlemez:** kişi kendi yazdığında konuşma o mesaja kadar okunmuş sayılır; ajanı yazınca sayılmaz. Kişinin okumadıkları okunmamış kalır; ajanın mesajı kişinin kendi mesajı olduğu için okunmamışa girmez, kişiye bildirim de gitmez.
- **Ajanın mesajı uygulamada:** sunucu mesajla birlikte ajanın adını da gönderir (`agentName`). Yüz kare ve vurgu renginde, ajanın baş harfi; adın yanında soluk " · Kaan Arslan". Aynı kişinin elle yazdığı mesajla ajanın mesajı birbirinin altına toplanmaz.
- **Sunucunun export'u:** `Chat/<room>/2026-10.md`, room'un mesajı yoksa dosyası da yok; ekler bir kez `Chat/_attachments/`'te, aylık dosyadan `../_attachments/` ile. Günler ve saatler sunucu sahibinin saat diliminde (uygulamanın bildirdiği), yoksa UTC. Konuşmanın Export…'u ile sunucunun export'u aynı dökümü kullanır.
- **Denenmeyen:** gerçek bir ajanla (Claude, ChatGPT) canlı sunucuda deneme; space'te "Chat" adlı bir klasör varsa export'ta aynı klasöre karışır.

## 25. Boş hâller ve telefonun yazma kutusu (24 Ekim, sonradan)

Kullanıcı iPhone'da denedi: ekran klavyeyle bozuluyordu, boş hâller (her space'te boş bir #general, hiç DM yok) ne taslağa ne kullanışlı bir sohbete benziyordu; masaüstü de boşken aynıydı. Taslak yalnız dolu hâli çizmişti. Yeni görünümler `design/mockups.html` Mesajlaşma bölümünde: **Boş**, **Boş DM**, **Telefon boş**, **Telefon yazarken**; aynı gün onaylandı. Kodda: `ChatStart.tsx` (konuşmanın başı, yazılabilecek kişiler), `Chat.tsx` (liste, yazma kutusu, katlanan mesaj), `PhoneChat.tsx`, `Phone.tsx`, `App.tsx` (Invite people), `ChatFaces.tsx`, `Sidebar.tsx`, stiller ve metinler.

- **iPhone'da büyüme:** telefonda yazma kutusunun editörü 13 piksellik yazıyla çiziliyordu; iOS 16 pikselden küçük bir alana odaklanınca sayfayı büyütüyor, ekran iki yandan kesiliyor, + ve mikrofon kayboluyordu. Yazma kutusu ve telefonda mesaj düzenleme kutusu 16 pikseldir.
- **Konuşmanın başı:** ilk mesajın üstünde, Slack'in kanal girişi gibi: room'un işareti (# ya da kilit) ya da kişinin büyük yüzü, adı, varsa konusu, ne olduğu ("This is the start of #general. Everyone in Klinitra is in this room, and everyone who joins Klinitra later."; public room'da herkesin bulup katılabildiği, private room'da yalnız içindekilerin gördüğü; DM'de yalnız ikinizin gördüğü), ne zaman açıldığı ya da DM'de kişinin sizinle hangi space'lerde olduğu. Altında ilk işler: general'da **Invite people to Klinitra** (telefonda Invite people), private room'da **Add people**, konusu yoksa **Add a topic**; Invite ve Add a topic yalnız room'u değiştirebilenlere (`manage`) görünür, Add people içindekilere. Invite people Settings › Spaces'i o space'in sayfasında açar (space bu cihazda değilse Spaces'te); Add a topic ve Add people Info'yu açar (bilgisayarda Settings ve People'da). Telefonda iş kartları yan yana, ikonu üstte.
- **Liste** (taslak: Boş, Boş DM, Telefon boş ve Telefon liste; 24 Ekim gece onaylandı): her space bir bölüm, Direct messages hep bir bölüm. **Bilgisayarda** başlıklar önceki gibidir: küçük, büyük harfle (ACME, DIRECT MESSAGES); ok ve katlama yoktur; listede ekleme satırı yoktur, ekleme fare üstündeyken başlıkta çıkan +'yla (space'te New room… ve Browse rooms…, Direct messages'ta New message…); çizgi yalnız Direct messages'ın üstündedir (kullanıcı 24 Ekim gece: oklu, çizgili, katlanan başlıkları istemedi, "eskisi nasılsa öyle olsun", "direct messages'da divider kalsın"); DM'lerin altında henüz yazılmamış kişiler, en çok beş, yüz, ad ve paylaşılan space'le. **Telefonda** liste Telefon boş taslağındaki gibidir: space başlıkları, her konuşma iki satır (adı; son mesajı ya da No messages yet; saati ve sayısı), satırların arasında çizgi yok, tek çizgi Direct messages'ın üstünde; DM'lerin altında yazılmamış kişiler ("In Klinitra · say hello"), kimseyle space paylaşılmıyorsa Invite people. Listede ekleme satırı ve katlama yoktur; oda ve mesaj sağ alttaki +'dan: New message, New room, Browse rooms. (Kullanıcı Slack'in telefon ekranını gösterince listeyi tek satırlı, katlanan, her space'te + Add room'lu yaptım; taslağa uymadığı için geri alındı. Slack'ten alınan, aşağıdaki sheet'lerdir.)
- **Telefonda oda açmak ve yeni mesaj, Slack'teki gibi** (kullanıcı Slack'in Create a Channel ve New Message ekranlarını gösterdi; taslak: Telefon liste ve Telefon oda): bunlar ekranın boyu kadar sheet'lerdir, başlıkta Cancel, ad ve sağda iş (uygulamanın telefondaki sheet'leri gibi). Sağ alttaki **+** bir menü açar: **New message**, **New room**, **Browse rooms**. **Create a room** üç adımdır: (1) birden çok space varsa space'ler üstte seçilir, sonra Name: büyük "# ad" satırı ve altında room'un ne olduğunu söyleyen kutu; Next. (2) Visibility: Public ya da Private, açıklamalarıyla; Create room'u açar; ad alınmışsa ya da geçersizse ilk adıma döner ve hata adın altında yazar. (3) Add people: space'in kişileri, arama alanı ve seçilen her biri için üstte bir çip; Add ya da Skip; room artık açık olduğundan kapatmak da room'u açar. Public room'da ve space'te başka kimse yoksa üçüncü adım yoktur. Konu sorulmaz, room'un girişindeki Add a topic'le eklenir. **Browse rooms**: birden çok space varsa üstte space'ler hap olarak, "Find a room" araması, room'lar adı, konusu ve private'ta kişi sayısıyla, katılınmışsa "Joined", altta Archived; dokunulan room açılır (katılmadan okunur, Join oradadır). **New message**: "To:" satırında seçilenler çip olarak ve "Find a room or person" alanı, boşken Backspace son çipi çıkarır, çipe dokununca çıkar; listede kişinin içinde olduğu room'lar ve space paylaştığı kişiler, en son yazışılan üstte, her satırda seçme dairesi; birden çok space varsa room'un altında space'i (iki general karışmasın). Room tek başına seçilir; kişi seçilince room'lar listeden kalkar, en çok sekiz kişi (dokuz kişilik grup). Altta konuşmadaki yazma kutusu: "Write a message", seçilince "Message Mert Kaya" ya da "Message #general"; Send konuşmayı açar (DM yoksa oluşturur, varsa onu kullanır) ve mesajı oraya gönderir; room'a ya da var olan DM'e giden mesaj sunucu yokken de kuyruğa girer. Yazılan, gönderilene kadar cihazda ayrı bir taslak olarak kalır.
- **Telefonda yazma kutusu, Slack'teki gibi:** kullanılmıyorken bir hap: solda + (yuvarlak), ortada "Message #general", sağda mikrofon. Kullanılırken (odakta, içinde yazı, ek ya da cevap varken) kart: yazı üstte; altta +, Aa, emoji, @ ve sağda Send. Aa biçim satırını kutunun üstünde açar, emoji tam listeyi kutunun üstünde tam genişlikte açar, @ mention listesini açar. Kutu en çok altı satır büyür, sonra içinde kayar (eskiden ekranın %30'u). Telefonda konuşma açılınca klavye kendiliğinden açılmaz. Ses kaydı hâlâ mikrofonu basılı tutarak, haptayken.
- **Uzun mesaj:** telefonda on iki satırı geçen mesaj katlanır, altında Show more; açılınca Show less. Gönderilmeyi bekleyen mesaj da katlanır. Bilgisayarda katlanmaz.
- **Kenar çubuğu:** Upcoming'in altında bir ayırıcı çizgi var; Chat ve altındakiler ondan sonra.
- **Denenmeyen:** gerçek iPhone'da klavye, odak ve büyümenin gittiği; denemede tarayıcı odağı bildirmediği için kart hâli yazı varken görüldü. Yalnız olunan bir sunucuda Invite people satırı bu ortamda görülmedi (denemede herkesin bir arkadaşı var).

## 26. Telefonda tek liste (6 Kasım)

Kullanıcı iPhone'da listeyi "çok kullanışsız" buldu. Dört space'in her biri bir başlık ve tek bir boş ya da az kullanılan general satırı alıyordu; ekranın yarısından çoğu buna gidiyordu. Bugün gelen DM en alttaydı, sağ alttaki + onun saatinin üstüne biniyordu. Satırda yalnız "general" yazdığı için hangi space olduğu başlığa bakmadan anlaşılmıyordu.

Piyasada: WhatsApp tek liste, en yeni üstte, üstte All, Unread, Groups çipleri. Teams'in telefon listesinde Unread, Chats, Channels çipleri ve en son mesaja göre sıra. Slack telefonda DM'leri ayrı sekmeye aldı, Home'da okunmamışlar filtresi var. Hiçbiri space başına başlık açıp tek satır koymuyor.

Taslak: `design/mockups.html`, Mesajlaşma › **Telefon tek liste** (6 Kasım onaylandı). Bu bölüm 25. bölümdeki telefon listesinin yerine geçer; bilgisayardaki liste değişmez.

- **Tek liste:** room'lar ve DM'ler birlikte, son mesajı en yeni olan üstte. Satır öncekiyle aynı: işaret ya da yüz, ad, son mesaj ya da taslak, saat, sayı, sessizse zil.
- **Room'un space'i:** adın yanında soluk " · Klinitra". Kişinin Chat'li tek space'i varsa yazılmaz. Birden çok sunucu varsa DM'in adının yanında sunucunun adı yazar (eski "Direct messages on …" başlığının yerine).
- **Çipler:** arama kutusunun altında All, Unread, Rooms, Direct. Unread okunmamışı olan konuşmalardır (sessizdekiler dahil). Seçilen çip bu cihazda kalır. Unread boşsa listede "You're all caught up." yazar.
- **No messages yet:** listenin sonunda bu başlığın altında hiç mesajı olmayan room'lar (ada göre) ve henüz yazılmamış kişiler (en çok beş, "In OZBI · say hello"). Kimseyle space paylaşılmıyorsa orada Invite people. Rooms çipinde yalnız room'lar, Direct'te yalnız kişiler kalır.
- **+ başlıkta:** "Chat" yazısının sağında. Sağ alttaki + kalkar, hiçbir satırın üstüne binmez. Menü aynı: New message, New room, Browse rooms.
- **Bildirim şeridi** arama kutusuyla çiplerin arasında, önceki gibi.
- **Kod:** yalnız web. `PhoneChat.tsx` (`PhoneChatList`: tek liste, çipler, No messages yet), `Phone.tsx` (Chat'te FAB yerine başlıktaki +), stiller ve metinler. Çipin seçimi `localStorage`'da. Sunucu ve core değişmez.
- **Deneme:** tarayıcıda telefon boyutunda iki kişiyle: sıra yeni mesajla değişiyor, çipler süzüyor, No messages yet'teki room'a ilk mesaj gidince yukarı çıkıyor, + menüsü açılıyor. Sonra iPhone'da.

## 27. Video her yerde oynasın (8 Kasım)

Eren iPhone'dan bir ekran kaydı gönderdi. Telefonda oynuyor, Windows'taki masaüstü uygulamasında süre ilerliyor ama görüntü siyah. İki neden var:

- **Video HEVC (H.265).** iPhone'un kamerası ve ekran kaydı varsayılan olarak bunu yazar. Windows masaüstü uygulamasının tarayıcı motoru (WebView2) HEVC'yi ancak Microsoft'un ayrı satılan HEVC Video Extensions'ı kuruluysa çözer. Firefox hiç çözmez. Kurulu değilse ses çalar, görüntü siyah kalır.
- **iPhone videoyu ölçemedi.** iPhone sayfaya konmamış ve oynatılmamış bir videonun karesini vermiyor; 8 saniye bekleyip ölçüsüz gönderdi. Mesajda genişlik, yükseklik, süre ve ilk kare yok; masaüstünde dikey video yatay siyah bir kutuda.

Üç parça:

### 27.1 iPhone'da ölçme

Video ölçülürken sayfaya görünmeden konur ve sessizce bir an oynatılır. Genişlik, yükseklik ve süre ilk bilgiyle (metadata) alınır; ilk kare 0,5 saniyedeki kare. Kare 3 saniyede gelmezse video ölçüsü ve süresiyle gider. Kod: `chatMedia.ts` `videoOf`.

### 27.2 Sunucu çevirir

- **Ne zaman:** mesaja video eklenince sunucu arka planda `ffprobe` ile görüntünün kodlamasına bakar. H.264 ise bir şey yapmaz. Başka bir şeyse (HEVC, VP9, AV1) `ffmpeg` ile H.264 ve AAC bir MP4 kopyası yapar. Mesaj beklemez, hemen gider.
- **Kopya:** `libx264`, `-preset veryfast -crf 23`, uzun kenar en çok 1920 (büyükse küçülür), ses AAC ise kopyalanır, değilse AAC 128k; `-movflags +faststart` (indirilirken oynamaya başlar). Videonun yönü korunur. HDR video (iPhone kamerası) SDR'a çevrilir, yoksa soluk görünür.
- **Eksikleri doldurma:** mesajda genişlik, yükseklik, süre ya da ilk kare yoksa sunucu `ffprobe` ve `ffmpeg` ile doldurur. İlk kare 0,5 saniyedeki kare, uzun kenar en çok 1280, WebP.
- **Sıra:** aynı anda bir video çevrilir, en çok iki çekirdekle (`-threads 2`), sunucunun öbür işlerini boğmasın diye. Bir çevirme 30 dakikayı geçerse bırakılır. Sunucu kapanırsa yarım kalanlar açılınca yeniden sıraya girer.
- **Eski videolar:** sunucu açılınca daha önce bakılmamış videolara sırayla bir kez bakar. Eren'in videosu da böyle düzelir.
- **ffmpeg yoksa:** sunucu Docker imajı dışında, ffmpeg'siz kurulduysa hiçbir şey çevrilmez, video eskisi gibi kalır. Sunucu açılışta bunu bir kez kaydına yazar.
- **Saklama:** kopya ve ilk kare de öbür dosyalar gibi digest'iyle saklanır. Aynı kalitede H.264, HEVC'nin aşağı yukarı iki katı yer tutar; 4K bir video 1920'ye indiği için kopyası aslından küçük de olabilir. Mesaj silinince satırıyla birlikte gider.
- **Yazılmayan:** export'a ve ajanın `messages` aracına yalnız asıl dosya girer. Download aslını indirir.

### 27.3 Uygulama oynatır

- Kopya hazırsa herkes kopyayı oynatır, iPhone da. Hazır değilse asıl dosya oynatılır.
- Bu bilgisayar aslının görüntüsünü çözemezse (açılınca genişliği 0 ya da hata):
  - **Çevriliyorsa:** ilk kare soluk, üstünde "Preparing this video for this computer…". Kopya hazır olunca kendiliğinden oynar.
  - **Çevrilemediyse ya da sunucuda ffmpeg yoksa:** ilk kare soluk, nedeni ve Download. Kodlama biliniyorsa "This video is HEVC (H.265), which this computer can't play.", bilinmiyorsa "This video can't be played on this computer."

### 27.4 Teknik

- **Tablo:** `message_files`'a üç sütun: `codec` (ffprobe'un dediği: `hevc`, `h264`), `play` (H.264 kopyanın digest'i), `play_state` (`NULL` bakılmadı, `same` zaten H.264, `converting`, `ready`, `failed`). `message_files_play` dizini.
- **API:** `ChatFile`'a `codec?`, `play?` (hazırsa), `preparing?: true` (çevriliyorken). `GET /api/v1/chat/files/:hash` kopyayı ve ilk kareyi de mesajın dosyası sayar: kopyayı mesajı görenler okur, başkası okuyamaz. Kopyanın türü `video/mp4`.
- **Canlı:** kopya hazır olunca, çevirme düşünce ya da eksikler dolunca mesajın `rev`'i artar ve konuşmadakilere `message` olayı gider; mesaj düzenlenmiş görünmez. Uygulama mesajı yerinde yeniler.
- **Kod:** sunucuda yeni `video.ts` (ffprobe ve ffmpeg'i `child_process.spawn` ile çalıştırır, sırayı tutar; komutlar kabuğa gitmez, argüman listesiyle); `chat.ts` video eklenince sıraya koyar, `file()` kopyayı tanır; `db.ts` sütunlar. Core `ChatFile` alanları. Web `ChatParts.tsx` `VideoBox`, metinler.
- **Docker:** `apps/server/Dockerfile`'da Debian'ın `ffmpeg` paketi (`--no-install-recommends`). Paket imaja 472 MB ekler (8 Kasım'da `node:24-slim` üstünde ölçüldü); içinde gereken her şey var: `libx264`, `aac`, `libwebp`, HDR için `zscale` ve `tonemap`. Hazır derlenmiş tek dosyalık (static) bir ffmpeg daha küçük olurdu ama Debian dışından gelir ve Debian'ın güvenlik güncellemelerini almaz. Sunucu yeni sürümle (0.2.37) yayınlanır.
- **Güvenlik:** ffmpeg dosyayı yalnız okur, çıktıyı sunucunun geçici klasörüne yazar, sonra digest'iyle yerine koyar. Dosya adı komuta girmez (yol digest'ten). Süre sınırı takılıp kalan bir çevirmeyi keser.

### 27.5 Testler

- **Sunucu (sahte çevirici ile, ffmpeg gerekmez):** H.264 video `same` olur, kopya yapılmaz; HEVC `converting`, sonra `ready`, `play` dolar, `rev` artar, konuşmadakilere olay gider; kopyayı mesajı gören okur, görmeyen 404 alır; çevirme düşerse `failed`; ölçüsüz videonun genişliği, yüksekliği, süresi ve ilk karesi dolar; açılışta bakılmamış eski video sıraya girer; silinen mesajın kopyası okunmaz.
- **Gerçek ffmpeg (makinede varsa, yoksa atlanır):** küçük bir HEVC video H.264'e çevrilir, `ffprobe` kopyada `h264` der.
- **Tarayıcı:** Claude'un tarayıcısında HEVC'yi çözemeyen durum: "Preparing…" görünür, kopya gelince oynar; çevrilemeyende neden ve Download.
- **Gerçek:** canlı sunucuda Eren'in videosu kopyalanır ve masaüstünde oynar; iPhone'dan yeni bir ekran kaydı dikey kutuda ilk karesiyle gelir.

### 27.6 Yazılırken

- **Ölçüler:** Eren'in ekran kaydı (HEVC, 1284 × 2778, 13 saniye, 17,7 MB) iki çekirdekle 10 saniyede çevrildi; kopya 886 × 1920 ve 1,1 MB, ilk karesi 22 KB. Debian'ın ffmpeg'i 5.1.
- **Yön:** telefonun yan kaydettiği dikey videoda yön `ffprobe`'un döndürme bilgisinden okunur; genişlik ve yükseklik gösterildiği gibi yazılır. ffmpeg kopyayı ve ilk kareyi dik yazar.
- **Aynı video bir daha:** aynı video yeniden gönderilir ya da forward edilirse sunucunun bulduğu (kopya, ölçü, ilk kare) ona da yazılır, yeniden çevrilmez. Çevirme sürerken gelen de bekleyenlere katılır; iş biter bitmez o videoyu taşıyan bütün mesajlar yenilenir.
- **ffmpeg'siz sunucu:** video "hazırlanıyor" görünmez; çözemeyen bilgisayar hemen nedeni ve Download'u gösterir.
- **Oynarken kopya gelirse:** oynayan video kesilmez; kopya bir sonraki oynatmada kullanılır.
- **Durum adları:** `play_state` `converting`, `same`, `ready`, `failed`; uygulamaya `preparing` ve `play` olarak gider.

## 28. Dosyalar mesajın içinde gider (18 Kasım)

Kaan iPhone'da LTE'deyken bir resim ekleyip yazı yazdı. Yazı gitti, resim gitmedi. Sunucunun kaydında 15:58:11'de yüklemenin bağlantısı yarıda kopmuş (`ECONNRESET`). Eskiden dosya, seçildiği anda kutunun üstündeki tepside yükleniyordu. Yüklenemeyen dosya tepside "!" ile kalıyor, Send yalnız yazıyı gönderiyordu. Yeniden deneme yoktu. Artık WhatsApp'taki gibi:

- **Kutuda:** seçilen dosya yazma kutusunun içinde, yazının üstünde durur; telefonda da kartın içinde. Burada yükleme yok, × ile çıkarılır. Send hemen basılır.
- **Send'den sonra:** mesaj konuşmaya hemen düşer. Resimler balonun içinde göründükleri gibi durur, soluk ve üstlerinde ne kadarının gittiğini gösteren bir halka. Öbür dosyalar adıyla ve yüzdesiyle görünür.
- **Birlikte gider:** mesaj, dosyalarının hepsi sunucuya ulaşınca gönderilir. Yazı dosyasız gitmez. Dosyası yüklenen bir mesaj, ondan sonra yazılanları bekletmez.
- **Yeniden dener:** sunucuya ulaşmayan dosya 2 sn, 5 sn, 15 sn, 30 sn ve 60 sn sonra yeniden gönderilir; cihaz yeniden internete bağlanınca beklemeden. Hepsi düşerse mesajda "Not sent" ile Retry ve Delete çıkar. Retry, gitmiş dosyaları yeniden göndermez.
- **Uygulama kapanırsa:** gönderilmemiş dosyalar cihazda (Cache Storage, `scrawl-chat-files` içinde `<sunucu>/unsent/<anahtar>`) durur. Uygulama açılınca mesaj resmiyle görünür ve gönderilmeye devam eder. Mesaj gidince ya da silinince cihazdakiler silinir.
- **Kod:** `chatStore.ts` `Pending.uploads` (`Upload`: ad, tür, boyut, ne kadar gittiği, ölçüsü, cihazdaki resmi, sunucudaki `ChatFile`), `send(..., blobs)`, `carry` (ölçer, küçük resmi ve dosyayı gönderir, yeniden dener), `forget`. `ChatParts.tsx` `Tray` (yalnız seçilenler) ve `Uploads` (balondaki resimler ve halka). Sesli mesaj eskisi gibi önce yüklenir.
- **Denendi:** Claude'un tarayıcısında, yerel sunucuyla: ilk üç yükleme düşürüldü, mesaj iki resmiyle gitti; altı yüklemenin hepsi düşürüldü, Not sent çıktı, Retry ile gitti; yükleme sürerken sayfa yenilendi, resim cihazdan okunup gitti; telefon görünümünde resim kartın içinde.

## 29. Link kısa görünür, altında sayfanın kartı (24 Kasım)

Eren, Chat'e yapıştırdığı uzun linkin (`utm`'leriyle iki satır) çirkin durduğunu söyledi ve WhatsApp'ın linkin altında çıkardığı başlığı örnek verdi. 24 Ekim'de "dış link önizlemesi" 1.4'te yapılmayacaklar arasındaydı. Kaan 24 Kasım'da hem kısaltmayı hem kartı onayladı. Taslak `design/mockups.html` › Mesajlaşma › Link ve Telefon link.

### 29.1 Ne görünür

- **Kısa link:** mesajda yazıldığı gibi duran adres kısa görünür: `teamgram.com/blog/tr/crminizle-konusun-teamgram-crmd…`. `https://` ve `www.` düşer, `?` ve `#` sonrası görünmez, yol kendi harfleriyle (`%C4%B1` değil `ı`) yazılır ve 40 karakterden sonra `…` ile kesilir. Açılan, kopyalanan ve fare üstündeyken görünen tam adrestir. `[yazı](link)` diye yazılmış linkin yazısı olduğu gibi kalır.
- **Kart:** mesajın altında, solda ince bir çizgiyle (Slack gibi): site adı, sayfanın başlığı (vurgu renginde, kalın), en çok iki satır açıklama, sağda küçük resim. Karta basınca link açılır.
- **Hangi link:** mesajdaki ilk web adresi. Birden çok link varsa yalnız ilkinin kartı çıkar (WhatsApp gibi). Room'da da DM'de de.
- **Kart yoksa:** sayfa kendini anlatmıyorsa (başlığı yoksa), sunucu sayfayı okuyamazsa ya da site geri çevirirse kart çıkmaz, link kısa hâliyle kalır.
- **Kaldırma:** kartı yalnız mesajı yazan kaldırır. Masaüstünde fare mesajın üstündeyken kartın yanında × çıkar. Menüde (masaüstünde sağ tık, telefonda basılı tutma) **Remove preview** var. Kaldırılan kart, mesaj aynı linkle düzenlense de geri gelmez.
- **Düzenleme:** mesaj düzenlenip ilk link değişirse yeni link okunur, eski kart gider. Link çıkarılırsa kart da gider.

### 29.2 Sunucu okur

Tarayıcı başka bir sitenin sayfasını okuyamaz (CORS). Kural da "mesaj kendiliğinden dışarı uzanmaz" (3.1). Bu yüzden sayfayı sunucu okur, cihaz siteye hiç gitmez. Resim de sunucuda saklanır, cihaz onu mesajın dosyaları gibi sunucudan alır.

- **Ne zaman:** mesaj kaydedilince. Mesaj hemen gider. İş, videolardaki gibi arka planda, sırayla yürür (27.2). Kart hazır olunca mesaj canlı kanaldan yeniden gönderilir, "edited" olmaz.
- **Ne okunur:** sayfanın başı. Önce `og:title`, `og:site_name`, `og:description`, `og:image`; yoksa `twitter:` etiketleri; o da yoksa `<title>` ve `description`. Site adı yoksa adresin kendisi (`www.` olmadan). Başlık en çok 200, açıklama 300 karakter.
- **Aynı link:** sayfanın söylediği bir gün saklanır, kartı olmayan bir saat. Aynı link o sürede yeniden okunmaz.
- **Kapanırken kalan:** sunucu kapanırken okunmamış linkler açılışta okunur.

### 29.3 Güvenlik

Sunucu bir adresi kullanıcı adına okuduğu için iç ağına ulaşmamalı (SSRF).

- Yalnız `http` ve `https`, yalnız 80 ve 443 portları.
- Bağlanmadan önce adresin IP'sine bakılır. `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16` (bulut meta verisi), `100.64.0.0/10`, `0.0.0.0/8`, ayrılmış ve çoklu yayın aralıkları, IPv6'da `::1`, `fc00::/7`, `fe80::/10` ve IPv4'ü taşıyan adresler reddedilir.
- Ad, bağlanırken çözülen adresle denetlenir (`lookup`), böylece arada başka adrese döndürülemez. Bu denetim her yönlendirmede yeniden yapılır. Yönlendirme en çok 3.
- Okuma süresi 5 sn. Sayfanın en çok 1 MB'ı okunur ve yalnız HTML ise. Resim en çok 2 MB ve yalnız PNG, JPEG, GIF ya da WebP.
- Sayfadaki hiçbir şey çalıştırılmaz: başlık ve açıklama düz yazı olarak saklanır ve çizilir.
- Kendi bilgisayarında denenen sunucu (`http://localhost`) yalnız o bilgisayarı da okuyabilir, başka iç adresi okumaz. İnternetteki sunucu hiçbir iç adresi okumaz.

### 29.4 Teknik

- **Sunucu:** `apps/server/src/unfurl.ts`: `reachable` (IP denetimi), `fetchPublic` (yönlendirme, süre ve boyut sınırları), `readHead` (etiketler), `previewOf` (sayfa ve resim), `Unfurls` (sıra). `chat.ts`: `send` ilk linki `preview_url` ve `looking` yazar, `edit` link değişince yeniden okutur, `removePreview`, `nextLink`, `keptPreview`, `linkDone`; mesajın resmi `file` ile mesajı görenlere açılır.
- **Veri:** `messages` tablosunda `preview_url`, `preview` (JSON), `preview_image`, `preview_state` (`looking`, `done`, `none`, `removed`); `link_previews` (adres, JSON, zaman). Mesaj uygulamaya `preview: { url, site, title, description?, image?: { hash, type } }` ile gider.
- **API:** `DELETE /api/v1/chat/messages/:id/preview` kartı kaldırır (yalnız yazan).
- **Uygulama:** `packages/editor/src/message.ts` `shortLink`; core `LinkPreview` ve `ChatClient.removePreview`; web `ChatParts.tsx` `LinkCard`, `Chat.tsx` mesaj satırı ve menü, `styles.css` ve `phone.css` `.ch-lc`.
- **Yapılmadı:** kartın başlığı ve açıklaması aramaya girmez; ajanın `messages` aracı ve export kartı göstermez; sitenin simgesi (favicon) alınmaz.

### 29.5 Testler

- **Sunucu:** ilk linkin sayfası bir kez okunur, kart mesaja yazılır ve konuşmaya söylenir; resim mesajı görenlere açılır, görmeyen 404 alır; aynı link yeniden okunmaz; yönlendirme izlenir; kendini anlatmayan sayfanın kartı yok; iç adres hiç okunmaz; düzenlenen mesajın yeni linki okunur; kartı yalnız yazan kaldırır ve aynı linkle düzenlense de geri gelmez; link okumayan sunucuda hiçbir şey okunmaz. `unfurl.test.ts`: iç ve dış adresler, etiketlerin sırası, resmin adresi, karakter kümesi.
- **Editör:** kısa link, `[yazı](link)` ve e-posta adresi olduğu gibi.
- **E2E (masaüstü ve telefon):** bilgisayardaki bir sayfanın linki kısa görünür, kart site, başlık, açıklama ve resimle gelir; masaüstünde ×, telefonda basılı tutup Remove preview kartı kaldırır.

## 30. Kalabalık listede space seçimi ve katlama (2 Aralık)

Kaan iki sorun gösterdi. Bilgisayarda space'e göre gruplama yerinde, ama oda ve kişi çoğalınca liste yönetilemiyor: dört space'in odaları ekranı dolduruyor, DM'ler aşağıda kalıyor. Telefonda odanın yanında space'i yazıyor, ama bir space'in odaları ve kişileri bir arada görülemiyor. Fable'a da danışıldı; ondan gelenler: space'in çip satırında olması, Rooms ve Direct'in bilgisayarda olmaması, başka space'teki okunmamış için nokta, çok DM varken yazılmamış kişilerin gizlenmesi, açık konuşmanın süzülse de durması. Katlamayı Fable önermedi, Kaan istedi. Taslak `design/mockups.html` › Mesajlaşma › **Telefon space**, **Kalabalık: onaylı**, **Kalabalık: onaylı, bir space** (2 Aralık onaylandı; yanlarındaki Kalabalık ve 1–5 düğmeleri tartışılan seçeneklerdir). Bu bölüm 25'teki "bilgisayarda katlama yok" kuralının yerine geçer; telefonun listesi 26'daki gibi kalır, yalnız space seçimi eklenir.

### 30.1 Bilgisayarda

- **Çip satırı:** arama kutusunun altında `All spaces ▾ · All · Unread`. Rooms ve Direct yoktur: liste zaten space başlıklarına ve Direct messages'a ayrılı. Unread yalnız okunmamışı olanları bırakır (sessizdekiler dahil, telefondaki gibi); başlıklar kalır, boş kalan başlık gizlenir; hiçbiri yoksa "You're all caught up."
- **Space çipi:** tıklayınca menü açılır: All spaces, sonra her space ve yanında bildirim veren okunmamışların sayısı, seçilenin yanında ✓. Bir space seçilince liste yalnız onun başlığı, onun kişileriyle olan DM'ler ve onun henüz yazılmamış kişilerinin hepsidir (beşle sınır yok). Çipte space'in adı yazar.
- **Nokta:** bir space seçiliyken başka bir space'te ya da onun dışında kalan bir DM'de bildirim veren okunmamış varsa çipte adın yanında nokta durur. Süzgeç okunmamışı saklamaz.
- **Katlama:** space başlığına tıklayınca katlanır, yeniden tıklayınca açılır; adın solunda küçük ok (açıkken aşağı, katlıyken sağa). Katlı başlığın altında yalnız okunmamışı olan odalar ve açık olan konuşma görünür. Direct messages da aynı biçimde katlanır. Hangi başlığın katlı olduğu bu cihazda kalır. Başlığın + düğmesi yerinde kalır.
- **Son DM'ler:** Direct messages en son yazışılan 10 DM'i gösterir; okunmamışı, taslağı olan ve açık olan DM bu sınırın dışında kalsa da görünür. Altında `All direct messages` ve sağında `6 more`; tıklayınca hepsi yerinde açılır (bu cihazda kalmaz, Chat yeniden açılınca 10'a döner).
- **Yazılmamış kişiler:** All spaces'ta bugünkü gibi en çok beş kişi; 10'dan çok DM varsa hiç gösterilmez, yazmak için başlığın +'sı (New message) var.

### 30.2 Telefonda

- **Space çipi:** All, Unread, Rooms ve Direct'in önünde `All spaces ▾`. Rooms ve Direct kalır (Kaan 2 Aralık). Çip satırı ekrana sığmazsa yana kayar.
- **Spaces sheet'i:** All spaces, sonra her space: adı, altında `6 rooms · 4 people`, sağda bildirim veren okunmamışların sayısı ve seçme dairesi. Dokununca seçilir ve sheet kapanır.
- **Bir space seçilince:** liste o space'in odaları ve onun kişileriyle olan DM'ler, en yeni üstte; odanın yanındaki " · Space" yazmaz. No messages yet altında mesajı olmayan odaları ve o space'in yazılmamış kişilerinin hepsi, "Say hello" ile. All, Unread, Rooms ve Direct bunun üstüne süzer. Çipte space'in adı yazar, başka yerde okunmamış varsa nokta durur.
- All spaces bugünkü listedir.

### 30.3 İkisinde de

- **DM'in space'i:** iki kişilik DM, o kişiyle paylaşılan her space'te görünür. Grup DM yalnız içindeki herkesin bulunduğu space'te görünür; farklı space'lerden kişiler varsa yalnız All spaces'ta. Ajanın DM'i, ajan hangi space'in general odasındaysa orada; hiçbirinde değilse her space'te (yazılırken bakılacak).
- **Space'in kişileri:** space'in general odasının üyeleridir (sunucu herkesi general'a koyar, 2.1). Sunucu ve core değişmez.
- **Açık konuşma:** süzgecin dışında kalsa da açıkken listede durur, katılmadan okunan room gibi.
- **Tek space:** kişinin Chat'li tek space'i varsa space çipi yoktur (telefonda " · Space" yazmama kuralıyla aynı).
- **Birden çok sunucu:** menüde ve sheet'te space'ler sunucunun adı altında gruplanır; seçim sunucu ve space ikilisidir.
- **Kalıcılık:** seçilen çip (`scrawl.chatChip`, bugünkü) ve space (`scrawl.chatSpace`, `url space`) bu cihazda kalır. Kayıtlı space artık yoksa All spaces; bilgisayarda kayıtlı çip Rooms ya da Direct ise All.

### 30.4 Teknik

- **Yalnız web.** Yeni `apps/web/src/chatFilter.ts`: `spacesOf(servers)` (space'ler, okunmamış sayılarıyla), `inSpace(server, chat, space)`, `fits(chat, { chip, space })`. `PhoneChat.tsx`'teki `fits` bunun yerine geçer; `Chat.tsx` `ChatList` aynısını kullanır.
- **`ChatStart.tsx`:** `teammatesOf` bugün her kişinin yalnız ilk space'ini tutuyor; kişinin bütün space'lerini tutar, `notWrittenTo(server, space?)` space'e göre süzer.
- **Bilgisayar:** `ChatList`'te arama kutusunun altında çip satırı ve space menüsü (uygulamanın açılır menüsü); başlıkta ok ve katlama (`scrawl.chatFolded`, `url space` listesi; Direct için `url direct`); Direct'te 10 sınırı ve `All direct messages` satırı.
- **Telefon:** `PhoneChatList`'te space çipi ve Spaces sheet'i (uygulamanın sheet'i).
- **Metinler:** `chat.allSpaces`, `chat.spaces`, `chat.allDirect`, `chat.nMore`, `chat.roomsPeople`, `chat.sayHelloHere`.

### 30.5 Testler

- **Birim (`chatFilter.test.ts`):** iki space'te olan kişinin DM'i iki space'te; farklı space'lerden kişilerle grup DM yalnız All spaces'ta; ajanın DM'i; iki sunucuda aynı adlı space; gizli ve arşivli konuşma; kayıtlı space'in kalkması; Unread ve space birlikte; `notWrittenTo` space'le.
- **E2E (masaüstü ve telefon):** bir space seçilince liste o space'e iner, başka space'e mesaj gelince çipte nokta çıkar; bilgisayarda başlık katlanınca okunmamış oda görünür kalır, katlama sayfa yenilenince durur; 10'dan çok DM'de `All direct messages` kalanları açar.

## 31. Room silme ve Slack gibi Info (3 Aralık)

Kaan bir room'u silmek istedi; yalnız Archive vardı. Slack'te kanalın ayarlarında public'e çevirme, herkes için arşivleme ve silme üç ayrı satırdır. Kaan Info penceresini de beğenmedi, Slack'in kanal ayrıntıları örnek verildi. Taslak `design/mockups.html` › Mesajlaşma › **Info: About**, **Info: Edit**, **Info: People**, **Info: Settings**, **Info: Delete room**, **Info: arşivli**, **Info: DM**, **Telefon: Delete room** (3 Aralık onaylandı). Bu bölüm 8.1'deki Info anlatımının yerine geçer.

### 31.1 Silme

- **Kim:** room'u açan kişi ve space'in Manager'ları, arşivi değiştirenlerle aynı. `general` silinmez. Arşivli room da silinir.
- **Ne gider:** mesajlar, ekleri, tepkiler, mention'lar, aramadaki kelimeleri ve üyeleri, herkes için, geri gelmez. Ek dosya diskten de silinir, sunucuda onu başka bir şey kullanmıyorsa (başka bir mesaj, gönderilmeyi bekleyen yükleme, space'in dosyası ya da sürümü).
- **Bilgisayarda** Info › Settings › Delete this room. Pencere sorar: "Delete #test2?", altında silinenler ve "arşivle, okunur kalsın" önerisi; "Yes, delete #test2 and everything in it" kutusu işaretlenmeden kırmızı Delete room çalışmaz.
- **Telefonda** Info sayfasında Leave room'un altında kırmızı Delete room; sheet sorar.
- Silinince herkesin listesinden düşer; açık olan konuşma kapanır, liste ilk konuşmaya döner. Silen kişiye "#test2 was deleted." yazar.

### 31.2 Bilgisayarda Info

- **Baş:** room'un işareti (# ya da kilit) ve adı büyük, ×. Altında zil bir düğmedir: şu anki seçim yazar (`All messages ▾`, `Muted until …`), tıklayınca seçenekler altında açılır; Esc yalnız seçenekleri kapatır. Arşivli room'da ve katılmadan okunan room'da zil yoktur. Eski alt çubuk kalktı.
- **Sekmeler:** About · People (`general`'da yok; 34. bölüm) · Media · Files · Voice · Links · Settings. Settings yalnız room'u değiştirebilende, `general`'da hiç yok.
- **About:** koyu zeminde kartlar. Room name ve Edit; Topic ve Edit, Created by (açan, gün, space; `general`'da "Everyone in … is in this room."), kırmızı Leave room; Export this room ve Export…. Edit satırın tamamıdır; küçük bir pencere açar (Rename room ya da Edit topic, Cancel ve Save), reddedilen ad pencerede yazar. Değiştiremeyen Edit görmez; konu yoksa "No topic". Arşivli room'u değiştiremeyen About'un başında arşiv notunu görür.
- **People:** Find people kutusu, Add people satırı, kişiler büyük yüzle; Remove, üstüne gelinen satırda düğmedir.
- **Settings:** Change to a public room ya da Change to a private room (bugünkü gibi sorar), kırmızı Archive room for everyone, kırmızı Delete this room. Arşivliyken başta "Archived on … It is read, not written." notu, Unarchive room ve Delete this room.
- **DM:** Settings yok. About'ta Export this conversation ve Hide conversation ("It leaves the list; New message brings it back.").

### 31.3 Telefonda

Info sayfası olduğu gibi kalır. Son iki grup: [Export…, Archive room] ve [Leave room, Delete room], ikincisi kırmızı ve simgesiz.

### 31.4 Teknik

- **Sunucu:** `DELETE /api/v1/chat/:id` → 204. `Chats.deleteRoom`: DM 400 `direct`, `general` 409 `general`, yetkisiz 403 `not-allowed`. Tek transaction'da `messages_fts`, `message_files`, `mentions`, `reactions`, `messages`, `chat_members`, `chats` silinir; room'un dosyalarının yazanlarına ait `chat_uploads` satırları da. Sonra kullanılmayan hash'ler (`message_files` hash/thumb/play, `messages.preview_image`, `chat_uploads`, `entries`, `versions` hiçbirinde yoksa) `Blobs.remove` ile diskten silinir. Space'in herkesine `chat` olayı gider; istemci listeyi yeniden alır, listede olmayan konuşma düşer. Bekleyen işler (push, link kartı, video, ajan uyandırma) mesajı bulamayınca bir şey yapmaz.
- **Core ve store:** `ChatClient.deleteRoom`, `chatStore.deleteRoom` (okunan arşivli room'u da bırakır). `visit()` aynı room'u yeni haliyle alır: arşivlenen room artık eski haliyle görünmez.
- **Web:** `ChatInfoDialog` yeniden yazıldı: `InfoAbout`, `InfoSettings`, `EditRoomDialog`, `KindAsk`; `NotifyBell`'in `pill` hali; `ConfirmDialog`'a `check` (kutu işaretlenmeden düğme çalışmaz, telefonda sheet). Telefonun About sayfası eski `About`'u kullanır.
- **Metinler:** `chat.deleteRoom*`, `chat.roomDeleted`, `chat.notDeleted`, `chat.about`, `chat.roomNameHead`, `chat.createdBy`, `chat.createdOn`, `chat.renameRoom`, `chat.editTopic`, `chat.save`, `chat.export*`, `chat.hideConversation`, `chat.hideAbout`, `chat.findPeople`, `chat.toPublic`, `chat.toPrivate`, `chat.archiveForEveryone`, `chat.deleteThisRoom`.

### 31.5 Testler

- **Sunucu (`chat.test.ts`):** Elif silemez; `general` silinmez; arşivli room silinir; room listeden, Browse rooms'tan, mesajlardan ve aramadan gider; yalnız onda olan foto diskten silinir, başka yerde kullanılan dosya kalır; ad yeniden kullanılır; açmadığı room'u Manager siler.
- **E2E:** bilgisayarda Rename room ve Edit topic pencereleri, Settings'te kutu işaretlenmeden Delete room çalışmaz, silinen room listeden gider; telefonda Delete room sheet'le sorar ve room listeden gider; zilin `Muted until` düğmesinden Unmute.

## 32. Odanın space'i her yerde yazar (18 Aralık)

Kaan telefon listesinde hangi odanın hangi space'te olduğunu bulamıyordu; birden çok space'te `general` olunca açtığı konuşmada da neye yazdığı belli değildi. Space ve sunucu aynı yerde, aynı soluk yazıyla duruyordu, sunucu adresi de her DM'de tekrar ediyor ve sığmıyordu. Fable'a da danışıldı; space'in harfleriyle rengi ve başlıktaki ikinci satır ondan da geldi. Kaan `general`'in ayrı yazılmasını istemedi: bütün odalar aynı biçimde. Bu bölüm 26'daki ve 6.4'teki ilgili yerlerin yerine geçer.

- **Oda satırı (telefon):** `general · Kuadron`. Sığmazsa odanın adı kısalır, space'in adı değil. Tek space varken ya da bir space seçiliyken space yazmaz (26 ve 30.2'deki gibi).
- **Space'in işareti:** odanın kutusunda space'in iki harfi ve rengi, köşede `#` ya da kilit. Aynı işaret Spaces sheet'inde ve telefonda odanın Info sayfasında. Renkler yüzlerin altı rengidir; space'lere en eskiden başlayarak sırayla verilir, altıya kadar aynı renk iki kez çıkmaz ve kişinin her cihazında aynıdır. Daha eski bir space'e sonradan katılınca ondan yenilerin rengi kayar.
- **DM:** sunucunun adresi yalnız aynı adda biri iki sunucuda da varsa, o satırlarda yazar.
- **Açık konuşma:** telefonda başlığın altında space (private odada `Kuadron · 4 people`), bilgisayarda adın yanında ` · Kuadron`. Yazma kutusu `Message #general in Kuadron`; telefondaki New message'da da öyle.
- **Bildirim:** `💬 #general · Kuadron · Mert`; sunucunun push'unda ve masaüstünün kendi bildiriminde, tepkilerde de.
- **Kod:** `chatFilter.ts` (`spaceHues`, `spaceLetters`), `PhoneChat.tsx` (`PhoneLead`, liste, Spaces sheet'i), `ChatFaces.tsx` (`messageTo`), `Chat.tsx` (başlıklar), `notify.ts`; sunucuda `chat.ts` (`titleFor`).

## 33. Açılan odayı herkes görür (29 Aralık)

Bir arkadaşı space'te iki public room açmış, Kaan görememişti: room yalnız Browse rooms'ta duruyordu, orada olduğunu söyleyen hiçbir şey yoktu. Herkesi kendiliğinden katmak istemedi, "belki bildirim falan istemez kişi". Taslak: `design/mockups.html`, Mesajlaşma › **Yeni oda**, **Yeni oda: katılmadan**, **Yeni oda: az**, **Telefon yeni oda** (29 Aralık onaylandı).

- **Soluk satır:** kişinin katılmadığı public room, space'inin başlığı altında, katıldıklarından sonra ada göre, soluk durur. Tıklayınca okunur; altta "You are reading #mobile." ve Join. Katılana kadar sayısı, bildirimi ve "New" çizgisi yoktur. Satırda Join yoktur. Ayrılınan room kaybolmaz, yeniden soluk olur. Arşivlenen yalnız Browse rooms'tadır.
- **`general`'da haber:** "**Elif Demir** opened #mobile", saati, altında konusu, yanında Join. `general`'ı okunmamış yapmaz, bildirim vermez. Join yerinde katar, room'u açmaz; katılınca düğme gider, satır kalır. Katılmadan önce yazılanlar okunmuş sayılır. Adına tıklamak room'u açar. Private room hiçbir yerde haber verilmez.
- **Nokta:** yeni room'un satırında, açılana kadar, en çok bir hafta. Bakıldığı her cihazda ayrı kalkar.
- **Katlı başlık ve Unread:** katlı başlık katılınmayanları gizler, noktalı olan kalır. Unread hiçbirini göstermez.
- **Telefon:** noktalı room listede açıldığı saatin yerinde, soluk, "Opened by Elif Demir · 2 people" satırıyla. Noktası kalkınca **Rooms you can join** başlığının altına, No messages yet'in üstüne iner.

**Teknik**

- **Haber mesaj değildir:** satır room'un kendisinden (`createdBy`, `createdAt`, `topic`) istemcide çizilir. Bu yüzden sayı ve bildirim doğurmaz; room'un adı değişince, room silinince ya da private olunca kendiliğinden uyar; eski room'lar da açıldıkları günde görünür.
- **Sunucu:** `GET /chat` ve `/chat/changes` `joinable` verir; eski uygulama katılınmış sanmasın diye `chats`'ten ayrıdır. Public room'daki değişiklik (açma, ad, arşiv, private yapma) space'in herkesine söylenir. Veritabanı değişmez.
- **Core ve store:** `applyChatChanges(kept, changes, reading)` okunan room'un mesajlarını tutar. Okunan room'un yeni mesajları, tekrar açılınca ve Join'de baştan istenir (`load`); public olmaktan çıkan room kapanır.
- **Web:** `chatOpened.ts` (nokta, `general`'ın satırları), `Chat.tsx`, `PhoneChat.tsx`, `Phone.tsx`.
- **Testler:** `chat.test.ts` (sunucu ve core), `chatOpened.test.ts`, `chatStore.test.ts`, `i-chat.spec.ts` (bilgisayar ve telefon).

## 34. Public room'a da kişi eklenir (1 Ocak 2027)

Public room'lara da kişi eklemek istendi. 8 Kasım'da public'in üyesi yok denip People kaldırılmıştı; artık ekleme ve çıkarma private'taki gibidir. Taslak: `design/mockups.html`, Mesajlaşma › **New room**, **Info: People, public**, **Info: public'ten çıkarma**, **Telefon oda** (New room 3).

- **Ekleme:** New room'da Public'te de People vardır, telefonda Create'ten sonra Add people gelir. Room'un başında ve Info › People'da Add people durur. Ekleyen room'un içindedir, eklenen space'tedir.
- **Kişi sayısı:** room'un başlığında, telefonda adının altında, bilgisayarda alt çubukta ve Browse rooms'ta public'te de yazar.
- **Eski mesajlar:** public'e eklenen, Join'deki gibi başlar: önce yazılanlar okunmuş sayılır. Private'ta değişmedi, geçmiş okunmamış gelir.
- **Çıkarma:** room'u açan ve space'in Manager'ları. Sorusu: "They can still find it, read it and join again." Çıkarılanda room soluk olur, noktası yoktur.
- **Haber yok:** eklenene ayrıca bildirim gitmez, private'ta da gitmez. Sonraki mesajlar room'un bildirim seçimine uyar.
- **Aynı kalan:** herkes bulur, katılmadan okur, Join ile katılır. `general`'da herkes zaten vardır: People, ekleme ve çıkarma yoktur.

**Teknik:** `chat.ts` `add` ve `leave` public'i de alır, `startRead` Join ile ortaktır; veritabanı değişmez. Eski sunucuda public'e sonradan ekleme ve çıkarma "It could not be changed" der. Testler: `chat.test.ts`, `chatStore.test.ts`, `i-chat.spec.ts`.

## 35. Webhook: başka uygulama odaya yazar (1 Ocak 2027)

Slack'teki gibi dışarıdan mesaj almak istendi: test uygulaması bitince "Tests passed" yazsın. Her webhook bir room'a aittir ve kendi adresi vardır. Taslak: `design/mockups.html`, Mesajlaşma, **whroom** ile başlayan on bir ekran (telefon **chphone14** ve **chphone15**).

### Kararlar

- **Kim ekler:** room'u açan ve space'in Manager'ları; `general`'da yalnız Manager'lar. Ötekiler webhook'ları görmez, yalnız mesajları görür. DM'de ve toplantıda webhook yoktur.
- **Nerede:** bilgisayarda Info › Settings'in üstünde Webhooks kartı, telefonda room'un sayfasında Webhooks satırı ve sayfası. `general`'ın Settings'i yalnız Manager'a görünür, içinde yalnız Webhooks vardır.
- **Ekleme:** yalnız ad sorulur (en çok 40 karakter), sonra adres bir kez gösterilir. Kaybolursa silinip yenisi eklenir. Ad sonradan değişmez.
- **Silme:** sorulur; adres hemen kapanır, yazdıkları room'da kendi adıyla kalır.
- **Mesaj:** "Test app · Webhook", gri kare yüz. Kimse düzenleyemez; silmek, tepki, cevap, iletme, To task ve To card her mesajdaki gibidir.
- **Mention ve haber:** metindeki `@room` ve `@Ad` mention olur. Mesaj room'un bildirim seçimine uyar: varsayılan All'da herkese haber verir, ekleyene de. Ajan uyandırmaz.
- **Kapsam dışı:** Slack'in `blocks` ve `attachments` alanları, dosya, düğme, webhook'tan kart ya da görev açma, iki yönlü bot.

### Adres ve istek

```bash
curl https://<sunucu>/hook/<anahtar> -H 'Content-Type: application/json' -d '{"text": "Tests passed"}'
```

Cevap Slack'inki gibi düz `ok`'tur. Ötekiler: adres yok ya da silinmiş 404, room arşivde 410, `text` boş 400, mesaj çok uzun 422, istek 256 KB'tan büyük 413, çok sık 429.

### Teknik

- **Anahtar:** 32 rastgele bayt; veritabanında yalnız özeti durur (`webhooks.key_hash`). Silinince satır kalır, özeti boşalır: eski mesajların adı buradan gelir.
- **Mesaj:** `messages.webhook_id`; `author_id` webhook'u ekleyendir, misafirde olduğu gibi. Bu yüzden "benim mesajım" diye bakan her yer `webhook` taşıyanı ayırır: düzenleme, okunmamış sayısı, tepki bildirimi, aramada From, hesap silme.
- **Yollar:** `GET`/`POST /api/v1/chat/:id/webhooks`, `DELETE …/:webhook`, dışarıya `POST /hook/:key`.
- **Eski istemci ve sunucu:** eski masaüstü mesajı ekleyenin adıyla gösterir. Eski sunucuda liste gelmez, kart ve satır görünmez.
- **Testler:** `chat.test.ts` (sunucu ve core), `i-chat.spec.ts`.

## 36. Connections: uygulama odalara kendi adıyla yazar (1 Ocak 2027)

Webhook (35) tek odaya yalnız metin yazar ve adresi elle kopyalanır. Zamanlanmış raporunu ve uyarısını gönderen bir uygulamaya yetmez: odaları listeden seçmesi, grafik ve dosya göndermesi, anahtar kopyalatmaması gerekir. Slack'teki uygulamalar gibi: uygulama bir kez eklenir, sonra her public room'a yazar. Taslak (1 Ocak'ta onaylandı): `design/mockups.html`, Mesajlaşma, **xap** ile başlayan dokuz ekran, telefon **chphone16** ve **chphone17**.

### Kararlar

- **Kim ekler:** uygulamadaki "Add to Scrawl" sunucunun izin sayfasını açar. Kişi girer, Manager'ı olduğu space'lerden seçer; listenin altında, yalnızca bu sunucuda yönettiği paylaşılan space'lerin göründüğü yazar. Yönettiği space yoksa sayfa kimden isteyeceğini söyler. Scrawl'da uygulama tanımlanmaz, anahtar kopyalanmaz.
- **Ne görür:** space'in public room'larının adı ve kişi sayısı. Mesajları okuyamaz, kişilerin listesini ve notları görmez.
- **Private room:** uygulama o room'da eklenene kadar room'un adını da görmez. Info › Settings'te ekleyip çıkaran, room'u açan ve space'in Manager'larıdır.
- **Nerede:** space'in sayfasında People'ın altında Connections (bir uygulama eklenince görünür), private room'un Info › Settings'inde Connections kartı, telefonda ikisinin sayfası. Ad "Apps" değildir: "New app" hazır uygulama şablonlarını açar.
- **Mesaj:** uygulamanın adı ve logosuyla, yanında "· App". Metin, tablo, resim ve dosya taşır. Düzenlenmez; silme, tepki, cevap ve bildirim webhook'taki gibidir.
- **Tablo:** mesajda markdown tablosu artık tablo olarak çizilir, geniş olan kendi içinde yana kayar. 7 Kasım'daki "mesajda tablo yoktur" kararını değiştirir; yazma kutusu aynı kalır.
- **Çıkarma:** space'in Manager'ı space'in sayfasından ya da uygulamanın kendisi. Uygulama o space'in hiçbir room'una yazamaz; yazdıkları kalır.
- **Kapsam dışı:** mesaj okuyan ya da cevap veren bot, düğme, mesajı sonradan değiştirme.

### Uygulama nasıl bağlanır

1. Uygulama kendini kaydeder: `POST /oauth/register`, `client_name`, `redirect_uris` ve istenirse `logo_uri` (yalnız `data:image/png`, `jpeg` ya da `webp`, en çok 64 KB; sunucu dışarıdan resim almaz).
2. Kişiyi `/oauth/authorize`'a gönderir: `scope=rooms`, PKCE (S256). Adresleri `/.well-known/oauth-authorization-server` söyler.
3. Dönen kodu `/oauth/token`'da anahtara çevirir. Anahtarın süresi yoktur ve yenilenmez; yalnız aşağıdaki kapıyı açar, `/api/v1` ve `/mcp` onu tanımaz.

| İstek | Ne yapar |
| --- | --- |
| `GET /app/v1/connection` | adı ve eklendiği space'ler |
| `GET /app/v1/rooms` | yazabildiği room'lar: `id`, `name`, `kind`, `space`, `people` |
| `POST /app/v1/files` | gövdesi dosyanın kendisidir; `hash` döner |
| `POST /app/v1/rooms/:id/messages` | `{"text": "…", "files": [{"hash", "name", "type", "width", "height"}]}` |
| `DELETE /app/v1/connection` | uygulamayı bütün space'lerden çıkarır |

Cevaplar webhook'unkiyle aynıdır: çıkarılmış uygulama 401, yazamadığı room 404, arşivdeki 410, çok sık 429.

### Teknik

- **Bağlantı istemci başınadır** (`connections.client_id`). Aynı istemciyle yeniden izin vermek anahtarı değiştirir ve yalnız izin verenin yönettiği space'leri yeniden seçer; ötekilerin Manager'larının eklediği kalır. Kimliği bir adres olan istemci (CIMD) `rooms` isteyemez: aynı adresi kullanan herkes tek bağlantı olurdu.
- **Tablolar:** `connections` (anahtarın yalnız özeti), `connection_spaces`, `connection_rooms` (private room'lar). Son space'ten çıkınca anahtar kapanır, satır kalır: eski mesajların adı ve logosu oradan gelir.
- **Mesaj** bir webhook'unki gibi durur: uygulamanın her room'da anahtarsız bir `webhooks` satırı vardır (`connection_id`). Ad, okunmamış sayısı, bildirim, arama, dışa aktarma ve hesap silme 35'teki gibi çalışır. İstemci farkı `webhook.app`'ten bilir.
- **Yollar:** `GET`/`DELETE /api/v1/spaces/:id/connections`, `GET`/`POST`/`DELETE /api/v1/chat/:id/connections`, `GET /api/v1/connections/:id/picture`.
- **Eski istemci ve sunucu:** eski istemci mesajı "· Webhook" diye ve logosuz gösterir. Eski sunucuda liste gelmez, Connections görünmez.
- **Testler:** `connections.test.ts`, `message.test.ts`, `i-chat.spec.ts`.

## 37. Report ve Block (1 Ocak 2027)

Apple, insanların yazıştığı uygulamada şikâyet, engelleme, süzme ve görünür bir iletişim adresi ister (`design/mobile.md` 2.9). Taslak ve beş karar 1 Ocak'ta onaylandı: `design/mockups.html`, **Report ve Block**.

### Kararlar

- **Block:** engellenen kişi hiçbir şey görmez. Mesajı ona gönderilmiş görünür ama engelleyene ulaşmaz; araması engelleyende çalmaz. Görev, kart ve notlar değişmez.
- **Direct mesaj:** engelleyen oraya yazamaz ve arayamaz; kutunun yerinde Unblock vardır. O sırada yazılanlar Unblock'tan sonra da gelmez.
- **Room'da:** engellenenin mesajı kapalı durur, art arda gelenler tek satırdır, Show açar. Okunmamış sayısına ve bildirime girmez. Üç ve daha çok kişilik direct de room gibidir.
- **Report:** sunucunun Owner'ına ve Admin'lerine gider, yalnız o mesajın kopyasıyla; konuşmanın geri kalanı açılmaz. Yazan kişi haber almaz; kendisi Admin'se şikâyet ona gitmez ve listesinde görünmez. Ondan başka kimse yoksa Owner'a gider ve pencere bunu söyler.
- **Sunucunun sayfasında:** Delete message, Remove from server…, Close report. Kapanınca kopya silinir.
- **Words not allowed:** Owner ya da Admin yazar, boş gelir. İçinde o kelime geçen mesaj gönderilmez, yazana hangisi olduğu söylenir, Edit metni kutuya geri koyar. Tam kelime, büyük küçük harf ve aksan ayırmadan; gönderilmiş mesajlar kalır. Webhook ve uygulama mesajlarına bakılmaz.

### Teknik

- **Tablolar:** `blocks`, `reports` (bir kişi bir mesajı bir kez; ikincisi öncekinin yerine geçer), `messages.kept_from` (iki kişilik direct'te kimden saklandığı). Kelimeler `meta`'da `chat_words`.
- **Okuma:** saklanan mesaj engelleyenin bütün okumalarından çıkar (sayfa, arama, dosyalar, dışa aktarma, sayılar). Room'daki mesaj gelir, istemci kapatır.
- **Yollar:** `PUT`/`DELETE /api/v1/me/blocks/:id`; `GET`/`POST /api/v1/chat/messages/:id/report`; `GET /api/v1/server/reports`, `DELETE /api/v1/server/reports/:message`, `DELETE /api/v1/server/reports/:message/message`; `PUT /api/v1/server/words`. Değişikliklerle birlikte `blocked` listesi gelir.
- **Bildirim:** `scrawl:server/<adres>` sunucunun sayfasını açar.
- **Eski istemci ve sunucu:** eski istemci room'daki mesajı kapatmaz. Eski sunucuda `blocked` gelmez, Report ve Block görünmez.
- **Testler:** `chat.test.ts`, `calls.test.ts`, `v-report-block.spec.ts`.

## 38. Telefonda açılan resim (1 Ocak 2027)

Onaylı taslak: `design/mockups.html`, Messaging, Telefon resim. Örnek WhatsApp. Yalnız telefonda (uygulama ve tarayıcı); bilgisayarda ışık kutusu kaldı, 2 Ocak'tan beri o da sohbetin bütün resimlerini gezer.

- Resim bütün ekrandadır. Üstte geri, gönderen ve zamanı, `···`; altta sohbetin küçük resimleri, Share, Copy, Reply, Forward. Basılı tutmak da `···`'ın listesini açar; orada Show in chat de vardır.
- Bir dokunuş yalnız düğmeleri gizler ya da geri getirir, iki dokunuş ve iki parmak büyütür. Yana kaydırınca sohbetin öteki resimleri gelir, aşağı çekince kapanır.
- Resimler `GET /chat/:id/shared`'den, eskiden yeniye; liste gelene kadar ve son 500 dosyadan eskiyse yalnız o mesajın resimleri gezilir. Engellenen kişinin kapalı mesajlarındaki resimler gelmez.
- Almadıklarımız: resmin altında cevap kutusu ve emoji, çizim, yıldız, silme.

## 39. Chat ve Calls öne çıkar (2 Ocak 2027)

Onaylı taslak: `design/mockups.html`, Messaging, Ayrı grup. Gelen geri bildirim: bilgisayarda Chat arkada kalıyor, göze hep panolar çarpıyor. Yalnız bilgisayarda; telefonda Chat ve Calls zaten kendi sekmeleri.

- Chat ve Calls kenar çubuğunda Search'ün hemen altında ayrı bir gruptur: simgeli, büyük, altında çizgi. Okunmamış sayısı Chat'in yanında, süren arama ve toplantı Calls'un altında. Sunucusu olmayanda grup yoktur.
- Chat'in kutusu yazılanı önce adlarda arar, sonuçlar listenin yerine gelir: People (son yazışılan önce, sonra hiç yazışılmamışlar), Rooms (katılınmamışlar da), en altta Search messages for…. Enter seçili satırı açar, oklar gezer, Esc siler.
- Bir konuşmada arama açıkken ya da süzgeç seçiliyken kutu yalnız mesajlarda arar.
- Almadıklarımız: kenar çubuğunu Work ve Chat diye ikiye bölmek (taslağı İki taraf; not ile sohbet ayrılıyor, yan yana açılamıyordu) ve son konuşmaları kenar çubuğuna koymak.
