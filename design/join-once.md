# Bir kez katıl

1 Ocak 2027: taslak (`design/mockups.html`, "Join once") ve beş karar onaylandı (PLAN 5.5, 4.9).

## 1. Neden

Davet edilen kişi linki tarayıcıda açıp kaydoluyordu, sonra uygulamayı indirip Settings'ten sunucuyu yeniden ekleyip giriş yapıyordu, telefonda bir kez daha. Aynı iş üç kez yapılıyordu ve bilişim ekibinden kimse yardımsız bitiremedi. Hesap bir kez açılır; öteki cihazlar giriş yapılmış bir cihazın koduyla girer.

## 2. Kararlar

1. **Davet sayfası** bilgisayarda önce uygulamayı kurdurur: 1 Install Scrawl, 2 Open it and join. Altında Continue in the browser. Telefonda ve uygulaması olmayan sistemde tek düğme web uygulamasını açar.
2. **Join your team** iki taraflıdır: I'm new here ve I have an account. Hesabı olandan ad istenmez, hesabı yoksa yeni hesap da açılmaz. E-posta kayıtlıysa pencere kendiliğinden öbür tarafa geçer.
3. **Add a device** Settings › Profile'dadır, istendiği zaman açılır; bir cihaz ilk kez bir space'e katılınca bir kez de kendiliğinden açılır.
4. **Yeni cihaz bir kez sorar:** "Sign in as Mert". Başkasının linkiyle onun hesabına girmeyi önler.
5. **Kişisel notlar** kodla yalnız sunucuda sync oluyorsa gelir. Olmuyorsa pencere söyler ve sync etmeyi önerir; OneDrive'daysa yeni cihazda Sync with OneDrive seçilir.

## 3. Şerit

Cihazda hiçbir şey sync olmuyorken ve hiçbir sunucuya giriş yokken görünür: bilgisayarda sekmelerin üstünde, açık sekme yokken de; telefonda tab bar'ın üstünde. × ile kapatılana kadar kalır, cihaz bir yere bağlanınca kendiliğinden gider. Üç yol vardır: Join your team, Sign in from another device, Sync with OneDrive. Dar pencerede Join your team ve More kalır. Kapatınca aynı yolları Not synced, telefonda Browse'daki Sync açar. Telefonun tarayıcısında Add to Home Screen şeridi önce gelir.

## 4. Kod

- Kodu sunucu üretir (`deviceCodes.ts`): bir kez, 10 dakika geçerlidir, yalnız özeti saklanır. Kodu üreten cihaz çıkış yaparsa ya da şifre değişirse kod ölür. Yeni cihaz kendi anahtarını alır.
- Link `https://app.scrawlnotes.com/#device=<sunucu>/<kod>,<sunucu>/<kod>` biçimindedir: cihazın girdiği her sunucudan bir kod. `#`'ten sonrası hiçbir sunucuya gitmez. Uygulama linki açılınca adresten siler.
- Masaüstü uygulaması `scrawl://open?join=…` ve `scrawl://open#device=…` linklerini açar; şemayı kurulum kaydeder.
- Cihazda o sunucuya başka hesapla giriş varsa kod reddedilir, önce çıkış istenir.
- Eski sunucuda kod yoktur; pencere sunucunun güncellenmesi gerektiğini söyler.

## 5. Giriş yapınca gelenler

Kişinin o sunucuda olduğu bütün space'ler cihaza gelir, bu cihazdan daha önce kaldırdıkları da (1 Ocak). Zaten giriş yapılmış bir sunucuda davetle bir space'e katılınca kaldırılanlar gelmez. Cihaz o sunucuya aynı hesapla bağlıysa kod, burada olmayan space'leri ekler. Sunucudan çıkarken birlikte gidenler (`design/server.md` 6, Çıkış) önce ve eski sıralarında gelir, kalanlar onlardan sonra. Personal, sunucuda varsa ve bu cihazdaki Personal boşsa ve hiçbir yere sync olmuyorsa bağlanır; doluysa olduğu gibi kalır.

## 6. iPhone

Safari ile ana ekrandaki Scrawl ayrı depolardır. Link Safari'de açılınca, orada hiçbir şey yokken önce ana ekrana ekletilir. Sayfanın manifest'i linkin adresiyle başlar, iOS da ana ekrandaki uygulamayı o adresle açar. Manifest'i `index.html`'deki script yazar: Safari ilk gördüğü manifest'i okur, sonradan değişeni duymaz (1 Ocak, iOS 27.3 simülatöründe ölçüldü). Uygulama her açılışta aynı adresle açıldığı için bitmiş ya da reddedilmiş link cihazda hatırlanır. Stay in Safari instead Safari'de sürdürür. Uygulama içindeki Sign in from another device kodu kamerayla da okur.
