# Bir kez katıl

1 Ocak 2027: taslak (`design/mockups.html`, "Join once") ve beş karar onaylandı (PLAN 5.5, 4.9). Aynı gün davet sayfası değişti: kayıt orada yapılır, kurulum ondan sonra gelir (taslak: "Önce kayıt, sonra kurulum"; bölüm 7).

## 1. Neden

Davet edilen kişi linki tarayıcıda açıp kaydoluyordu, sonra uygulamayı indirip Settings'ten sunucuyu yeniden ekleyip giriş yapıyordu, telefonda bir kez daha. Aynı iş üç kez yapılıyordu ve bilişim ekibinden kimse yardımsız bitiremedi. Hesap bir kez açılır; öteki cihazlar giriş yapılmış bir cihazın koduyla girer.

## 2. Kararlar

1. **Davet sayfası** hesabı açar ya da giriş yaptırır, sonra cihaza uygun kurulumu gösterir (bölüm 7).
2. **Join your team** iki taraflıdır: I'm new here ve I have an account. Hesabı olandan ad istenmez, hesabı yoksa yeni hesap da açılmaz. E-posta kayıtlıysa pencere kendiliğinden öbür tarafa geçer.
3. **Add a device** Settings › Profile'dadır, istendiği zaman açılır; bir cihaz ilk kez bir space'e katılınca bir kez de kendiliğinden açılır.
4. **Yeni cihaz bir kez sorar:** "Sign in as Mert". Başkasının linkiyle onun hesabına girmeyi önler.
5. **Kişisel notlar** kodla yalnız sunucuda sync oluyorsa gelir. Olmuyorsa pencere söyler ve sync etmeyi önerir; OneDrive'daysa yeni cihazda Sync with OneDrive seçilir.

## 3. Şerit

Cihazda hiçbir şey sync olmuyorken ve hiçbir sunucuya giriş yokken görünür: bilgisayarda sekmelerin üstünde, açık sekme yokken de; telefonda tab bar'ın üstünde. × ile kapatılana kadar kalır, cihaz bir yere bağlanınca kendiliğinden gider. Üç yol vardır: Join your team, Sign in from another device, Sync with OneDrive. Dar pencerede Join your team ve More kalır. Kapatınca aynı yolları Not synced, telefonda Browse'daki Sync açar. Telefonun tarayıcısında Add to Home Screen şeridi önce gelir.

## 4. Kod

- Kodu sunucu üretir (`deviceCodes.ts`): bir kez, 10 dakika geçerlidir, yalnız özeti saklanır. Kodu üreten cihaz çıkış yaparsa ya da şifre değişirse kod ölür. Yeni cihaz kendi anahtarını alır.
- Link `https://app.scrawlwork.com/#device=<sunucu>/<kod>,<sunucu>/<kod>` biçimindedir: cihazın girdiği her sunucudan bir kod. `#`'ten sonrası hiçbir sunucuya gitmez. Uygulama linki açılınca adresten siler.
- Masaüstü uygulaması `scrawl://open?join=…` ve `scrawl://open#device=…` linklerini açar; şemayı kurulum kaydeder.
- Cihazda o sunucuya başka hesapla giriş varsa kod reddedilir, önce çıkış istenir.
- Eski sunucuda kod yoktur; pencere sunucunun güncellenmesi gerektiğini söyler.

## 5. Giriş yapınca gelenler

Kişinin o sunucuda olduğu bütün space'ler cihaza gelir, bu cihazdan daha önce kaldırdıkları da (1 Ocak). Zaten giriş yapılmış bir sunucuda davetle bir space'e katılınca kaldırılanlar gelmez. Cihaz o sunucuya aynı hesapla bağlıysa kod, burada olmayan space'leri ekler. Sunucudan çıkarken birlikte gidenler (`design/server.md` 6, Çıkış) önce ve eski sıralarında gelir, kalanlar onlardan sonra. Personal, sunucuda varsa ve bu cihazdaki Personal boşsa ve hiçbir yere sync olmuyorsa bağlanır; doluysa olduğu gibi kalır.

## 6. iPhone

Safari ile ana ekrandaki Scrawl ayrı depolardır. Link Safari'de açılınca, orada hiçbir şey yokken önce ana ekrana ekletilir. Sayfanın manifest'i linkin adresiyle başlar, iOS da ana ekrandaki uygulamayı o adresle açar. Manifest'i `index.html`'deki script yazar: Safari ilk gördüğü manifest'i okur, sonradan değişeni duymaz (1 Ocak, iOS 27.3 simülatöründe ölçüldü). Uygulama her açılışta aynı adresle açıldığı için bitmiş ya da reddedilmiş link cihazda hatırlanır. Stay in Safari instead Safari'de sürdürür. Uygulama içindeki Sign in from another device kodu kamerayla da okur.

## 7. Davet sayfası: önce kayıt, sonra kurulum

Davet edilen kişide neredeyse hiçbir zaman Scrawl kurulu değildir; link hep tarayıcıda açılır. Bu yüzden işi o sayfa bitirir, kimse web uygulamasına zorlanmaz. Uygulamadaki girişler (şerit, Join your team, Settings) olduğu gibi kalır.

- **`/join/<kod>`:** I'm new here ve I have an account. E-posta kayıtlı çıkarsa sayfa öbür tarafa geçer ve şifresini ister. Aynı linke yeniden basan giriş yapar ve kurulum sayfasına döner.
- **`/install`:** Mac ve Windows'ta Install Scrawl ve Open Scrawl, altında telefon için QR, en altta Use it in the browser. iPhone ve iPad'de TestFlight (App Store'a çıkınca App Store). Android ve Linux'ta web uygulaması; Android'de Add to Home Screen şeridi içeride çıkar.
- **TestFlight linki** `joinPages.ts`'teki `TESTFLIGHT` sabitidir. Apple bir sürümü onaylayıp link açılana kadar boştur; iPhone o zamana kadar Android gibi web uygulamasını açar ve ana ekrana ekler.
- **Giriş kodla geçer:** sayfa cihaz gibi giriş yapar, anahtarı sekmenin `sessionStorage`'ında durur. Open Scrawl'ın linkinde bölüm 4'teki kod vardır; kurulum 10 dakikadan uzun sürebildiği için sayfa onu 5 dakikada bir ve her basıştan sonra yeniler.
- **QR** `https://<sunucu>/install#<kod>` adresidir: telefon aynı kurulum sayfasını giriş yapmış olarak açar. Bir kez çalışır; kullanılınca sayfa söyler ve New code verir.
- **Kurulum linki neden sunucuda:** iOS, `app.scrawlwork.com`'daki bir sayfadan basılan `app.scrawlwork.com` linkini uygulamada açmaz; sunucunun adresinden basılanı açar.
- **Şifremi unuttum:** e-posta gönderilmez. İstek, kişiye link verebilenlere bildirilir (Owner; Member için Admin'ler de) ve sunucunun sayfasında Copy link ve Dismiss ile durur; şifre değişince kendiliğinden gider. Aynı kişi için günde bir kez bildirilir, aynı adresten dakikada beş istek alınır. Cevap hesap olsa da olmasa da aynıdır. Davet linki tek başına şifre değiştirmez: linki gören herkes başkasının hesabına girerdi.
- **Şifre linki** aynı sayfada yeni şifreyi alır ve kurulum sayfasına geçer.
