# Sunucuda dosya ve klasör yetkisi (taslak)

Durum: 24 Ekim 2026, onaylı. Kararların hepsi konuşularak verildi (11. bölüm); 12. bölümdeki dört karar önerildiği gibi onaylandı. PLAN'a 20. aşama olarak işlendi (13. bölüm); Dropbox, S3 ve GitHub 21, Google Drive 22, Mobil 23 oldu. Roadmap'te faz 20, kartlar ROA-256–260. 25 Ekim'de App'in girişi, menüsü ve satırları (`design/app-home.md`) önüne alındı: bu aşama 22, Roadmap'te faz 22. Mockup 24 Ekim'de onaylandı (`design/mockups.html`, Dosya ve klasör yetkisi); 2.4, 2.6 ve 3. bölüm ona göre. Aynı gün Create'e, kenar çubuğundaki New folder satırına ve New app'e Access eklendi ve onaylandı (3.4, 4.4, 5.4). Kodda bir şey yazılmadı; kod kullanıcı söyleyince başlar. PLAN'ın Sonraya kalanlarındaki "sunucuda ince yetkiler" maddesinin klasöre göre yetki kısmıdır. Salt okunur hiç olmayacak; PLAN'dan da çıkarıldı (11. bölüm, 9. karar).

10 Aralık 2026 güncellemesi: PLAN'da bu aşama 26'dır. Gruplar 10 Aralık'ta sonraya bırakıldı (PLAN, Sonraya kalanlar; taslağı `design/groups.md`): bu aşama kişilerle yapılır, yetki listesi sonra grup alacak biçimde kalır (`access_grants.kind`). Taslak Fable'la bugünkü koda karşı yeniden incelendi; Ekim'den sonra sunucuya gelen özelliklerin kaçırdıkları eklendi (4.10 ve ilgili bölümler). Owner ve Admin artık kısıtlı şeyi kendiliğinden görmez (2.7); kararlar 14. bölümde.

## 1. Kapsam

Sunucudaki paylaşılan bir space'te bir dosya ya da klasör yalnız seçilen kişilere görünür. Örnek (mockup'takiyle aynı): Acme space'inde Finance klasörünü yalnız Deniz ve Mert görür; Elif ve Jonas için Finance hiç yoktur. Kaan sunucunun Owner'ı, Lena Admin'i; listede olmadıkları için Finance'ı onlar da görmez, yalnız sunucunun sayfasında adını ve listesini görürler (2.7).

- Yetki dosyaya da klasöre de verilir: not, görev listesi, pano, koleksiyon, keys dosyası, klasör.
- Pano ve görev listesi tek dosyadır. Kart ya da görev tek başına kısıtlanmaz; bütün pano ya da liste kısıtlanır.
- Koleksiyonun içindeki tek bir kayıt kısıtlanmaz; koleksiyonun tamamı kısıtlanır (PLAN 4.6, kayıt bazında yetki yok).
- Tek tür yetki vardır: gören düzenler.
- Yalnız sunucudaki paylaşılan space'lerde. Kişisel space'te başka kimse yoktur; OneDrive'daki bir space'te yetki OneDrive'ındır (PLAN, Çok kullanıcı).

## 2. Kurallar

### 2.1 Kim görür

- Kısıtlanmamış her şeyi space'teki herkes görür, bugünkü gibi.
- Kısıtlanmış bir dosyayı ya da klasörü yalnız listesindekiler görür. Listede olmayan onu hiç görmez: adını, içini, çöpteki kopyasını, eklerini.
- Kısıtlı bir klasörün içindeki her şey aynı kısıtı taşır. İçerideki bir şey ayrıca kısıtlanırsa onu iki listede de olanlar görür. Bu yüzden listeye yalnız onun bulunduğu yeri gören kişiler eklenebilir.
- Sunucunun Owner'ı ve Admin'leri de kısıtlı bir şeyi yalnız listedeyse görür; kısıtlı şey cihazlarına da inmez. Gerektiğinde sunucunun sayfasından kendilerini ekler (2.7). Üyesi olmadıkları bir space'e bugünkü gibi girmezler, kişisel space'leri görmezler. "Herkes yalnız davet edildiği space'leri görür" kuralı (`design/server.md` 11, 2. karar) aynen kalır.

### 2.2 Kim düzenler

- Bir dosyayı ya da klasörü gören herkes onu kısıtlayabilir. Kısıtlayan kişi "kuran"dır ve listede kendisi de vardır.
- Sonra listeyi onu gören herkes düzenler: kişi ekler, kişi çıkarır. Owner ve Admin listede olmasalar da sunucunun sayfasından düzenler (2.7).
- Kuranı listeden yalnız Owner ve Admin çıkarır. "Yalnız ben değiştireyim" diye bir kilit yoktur. Bu Google Drive'ın varsayılanıdır: düzenleyen paylaşımı da değiştirir ama owner'ı çıkaramaz.
- Owner ya da Admin kuranı listeden çıkarırsa, ya da kuran space'ten çıkarılırsa listede korunan kimse kalmaz.
- Listedeki herkes space'ten çıkarılırsa öğeyi kimse görmez; sunucunun sayfasındaki listede durur ve Owner ya da Admin kendini ekleyip açar (2.7).
- Kısıtı kaldırmak, yani yeniden herkese açmak, yalnız kuranın, onu gören space Manager'larının, Owner'ın ve Admin'lerin işidir. Listeyi düzenleyen biri, kuranın kurduğunu tek hareketle bozamaz. Google Drive'da da bir klasörü kısıtlamak My Drive'da owner'ın, shared drive'da Manager'ın işidir.

### 2.3 Taşıma: yetki öğeyle gider

- Taşımak bir şeyi daha görünür yapmaz. Kısıtlı bir dosya kısıtsız bir klasöre taşınırsa kısıtı onunla gider. Herkese açmak için kısıtı değiştirmek gerekir.
- Daha kısıtlı bir yere taşınan şey oranın kısıtını da alır: iki listede de olanlar görür.
- Ad değiştirmek de bir taşımadır; kısıt yeni adla sürer.
- Çöpe atmak da bir taşımadır. Finance'tan silinen bir not çöpte de yalnız Finance'ı görenlere görünür; çöpten geri alınınca yerine kısıtıyla döner.

### 2.4 Görmesi bitince

- Bir kişinin bir şeyi görmesi bittiğinde (listeden çıkarıldı, kısıt kuruldu, kısıtlı bir yere taşındı) o şey kişinin bütün cihazlarından doğrudan silinir, çöpe gitmez.
- Cihazda yapılmış ama henüz gönderilmemiş değişiklik de onunla gider. Klasörse, içinde bu cihazda açılıp gönderilmemiş dosyalar da klasörle gider.
- Sync paneli bunu söyler: space'in Done sekmesinin başında **Removed from this device** grubu, altında "You no longer have access to these." ve silinenler; bir klasör tek satırdır ("Finance · 2 items"). Son turun özetinde de yazar: "1 removed from this device". Silinenlerden biri açık bir sekmedeyse sekme kapanır.
- Kapalı bir cihazdaki kopya, cihaz sunucuya ilk bağlandığında silinir. O zamana kadar cihazda durur; bütün sync araçlarında böyledir.

### 2.5 Ekler

Resim ve PDF gibi ekler space'in en üstündeki ortak `_attachments/` klasöründe durur. Finance'taki bir notun faturası da oradadır. Bir ek, onu kullanan notun, kartın, görevin ya da kaydın yetkisini alır ve bunu sunucu kendisi çıkarır (4.2):

- Ek, onu kullananlardan en az birini görene görünür; çöpteki kullananlar da sayılır. Hem kısıtlı bir notta hem herkese açık bir notta kullanılan ek herkese görünür.
- Kullanıcının bir şey yapması gerekmez. Ajanın ya da başka bir programın eklediği ek de aynı kurala uyar.
- Henüz hiçbir yerde kullanılmayan yeni bir ek yalnız yükleyene görünür. Uygulama eki nottan önce gönderir; ek arada bir başkasının cihazına inmemelidir.
- Files ekranına doğrudan eklenen dosya bir yerde kullanılmaz ama herkesindir: uygulama onu "herkes görür" işaretiyle gönderir. İlk kez bir yerde kullanılınca o da bu kurala girer. (10 Aralık, 3. dilimde eklendi: işaret olmasa Files'a konan dosyayı yalnız koyan görürdü.)
- Bugün kullanılmayan ekler geçişte herkese açık kalır, kimsenin cihazından bir şey silinmez. Böyle bir ek ilk kez bir yerde kullanılınca bu kurala girer.

### 2.6 Aynı ad

Yollar büyük-küçük harfe bakmadan tek sayılır. Bir kişi, göremediği bir dosyayla aynı yerde aynı adı kullanırsa dosyası kendiliğinden yeniden adlandırılır ve öyle gönderilir: "Plan.md" "Plan 2.md" olur, klasör de aynı biçimde. Bu cihazdaki linkler uygulamadaki Rename'deki gibi yeni adı izler. Sync panelinin Done sekmesinde dosyanın altında: "Acme has something by this name that you can’t see, so this was renamed Plan 2." Bu, orada göremediği bir şey olduğunu söyler; yollarla tutan bir depoda bundan kaçınılamaz. Çöpteki ve eklerdeki adlar saat taşıdığı için orada neredeyse hiç olmaz. (10 Aralık'ta değişti, 14. bölüm 3. karar.)

### 2.7 Owner ve Admin

- Kısıtlı bir şeyi kendiliğinden görmezler (2.1).
- Sunucunun sayfasında (Settings › Spaces › Servers) **Restricted** bölümü yalnız onlara görünür: üyesi oldukları space'lerdeki kısıtlı dosya ve klasörler, her birinin adı, yeri ("Acme › Sales"), kuranı ve listesi. Adını görürler, içini görmezler.
- Oradan kendilerini listeye ekler, listeyi düzenler, kuranı çıkarır ya da kısıtı kaldırırlar (2.2).
- Owner ya da Admin kendini bir listeye eklediğinde listedekilere bildirim gider: "Lena Hartmann, an admin, can now see Finance." (Uygulama kişinin zamirini bilmez; metin "herself" gibi bir zamir kullanmaz.) Gizli giriş yoktur.
- Sunucuyu kuran kişi diskteki her şeye yine ulaşır (7. bölüm). Bu yetki uygulamada kimin gördüğüdür, şifreleme değildir; Help bunu söyler.

## 3. Ekranda

Mockup: `design/mockups.html`, Dosya ve klasör yetkisi (24 Ekim'de onaylandı; 10 Aralık'ta güncellendi ve onaylandı: Owner ve Admin satırı, listede herkes, ad çakışması, Restricted, Only you). Masaüstünde Menu, Restrict, As a member, Restricted, Restricted: add yourself, A note, Only you, Create, Create: Access, Create: only you, Create: people…, Create: chosen, Create in Finance, New folder, New folder: Access, New folder: only you, New app, New app: summary, Files, Search, Sync; telefonda beş sayfa.

### 3.1 Access penceresi

- **Nerede:** yalnız sunucudaki paylaşılan space'lerde, dosyanın ve klasörün menüsünde, Move to… ve Rename'den sonra **Access…**; kenar çubuğundaki satırın ve sekmenin menüsünde. Telefonda satır basılı tutulunca ya da sayfanın ··· menüsünde açılan action sheet'te, yanında listedeki kişi sayısıyla ("2 people").
- **Başı:** öğenin simgesi, adı ve yeri ("Folder in Acme", "Note in Acme › Sales").
- **Who can see it:** alt alta üç seçenek: **Everyone in Acme** ("All 6 people in Acme."), **Only you** ("No one else sees it, not even its name.") ve **Only these people** ("The people you pick; no one else sees its name."). Only you yalnız kendine ayırmanın tek tıklık yoludur (10 Aralık, 14. bölüm 9. karar): seçilince People listesi kalkar, liste yalnız kişinin kendisidir. Yalnız kurana görünür, ya da henüz kısıtsız bir şeyi şimdi kısıtlayıp kuran olacak olana; başkası için kuranı listeden çıkarmak olurdu, onu yalnız Owner ve Admin yapar (2.2), o yüzden ona hiç görünmez. Herkes kaybedecekse uyarı adları tek tek saymaz: "Everyone else in Acme will no longer see …". Herkese açamayan biri için ilki soluk ve kapalıdır, altında: "Only Deniz Ak, who set this up, Acme’s managers and the server’s owner and admins open it to everyone." (2.2) Öğe kısıtlı bir klasördeyse ilk seçenek o klasörü görenlerdir: **Everyone who sees Finance**, altında onların adları.
- **People:** o şeyin bulunduğu yeri görenler, her biri bir kutuyla. Owner ve Admin de space'teki herkes gibi burada, adlarıyla; listeye eklenebilirler. Sıra pencere açıldığındaki haldir: kuran, listedekiler, sonra diğerleri; işaretlendikçe satırlar yer değiştirmez. Kişi kendi satırında "you" görür. Kuranın satırında **Set this up**; bir üyeye kutusu soluk ve kapalıdır, Owner ve Admin'e açıktır.
- **Değişen satır:** eklenenin sağında **Gets access**, çıkanın sağında **Loses access**.
- **Owner ve Admin:** listenin altında tek satır: "The server’s owner and admins see only its name, unless they are on the list." (2.7) Pencere sunucunun sayfasından da açılır; orada listede olmayan Owner ya da Admin kendi satırında "you" görür, kendini işaretlerse Gets access ve Save'in üstünde: "Deniz Ak and Mert Kaya are told you added yourself."
- **Uyarı:** biri erişimi kaybedecekse (listeden çıkıyor ya da öğe ilk kez kısıtlanıyor) Save'in üstünde: "Elif Demir and Jonas Weber will no longer see Finance. It is deleted from their devices, with anything not sent yet." Kimse kaybetmiyorsa uyarı yoktur.
- **Kaydetmek:** **Cancel** ve **Save**. Dışarı tıklamak kaydetmez, çünkü birini çıkarmak o şeyi onun cihazlarından siler.
- **Telefonda:** aynısı büyük bir sheet'te. Üstte Cancel, Access ve Save; seçenekler, People'da kutu yerine sağda işaret; uyarı listenin altında, Owner ve Admin satırı en altta.

### 3.2 Kilit

Kısıtlı dosya ve klasörlerin adının yanında, onları görenlere küçük bir kilit: kenar çubuğunda, Files'ta, aramanın sonuçlarında ve telefonda Browse'da. Bir ek, onu kullanan kısıtlıysa Files'ta kilitle görünür (2.5).

### 3.3 Sync paneli

- **Done:** başında Removed from this device grubu (2.4), sonra turun geri kalanı; göremediği bir şeyle aynı adı taşıdığı için yeniden adlandırılan dosya, nedeniyle (2.6).
- Telefonda space'in Sync sayfasında aynısı.

### 3.5 Sunucunun sayfası

Settings › Spaces › Servers'taki sunucu sayfasında, yalnız Owner ve Admin'e, hesapların altında **Restricted** bölümü (2.7). Her satırda öğenin simgesi, adı ve kilit; altında yeri ve kuranı ("Acme › Sales · Mert Kaya set this up"); sağda listedekilerin yüzleri, listede kimse kalmadıysa "No one". Satır Access penceresini açar (3.1). Başlığın altında: "Files and folders only some people see, in the spaces you are in: you see their names, not what is in them. Open one to change its list; if you add yourself, the people on it are told." Telefonda sunucunun sayfasında aynı bölüm, satır Access sheet'ini açar.

### 3.4 Create

Bir şey oluşturulurken de kısıtlanabilir, böylece bir an bile herkese açık kalmaz.

- **Nerede:** yalnız sunucudaki paylaşılan space'lerde, Create'in ikinci adımında Folder'ın altında **Access** satırı. Telefonda New note, New board gibi sheet'lerde Folder'ın altında. Folder kişisel space'e ya da OneDrive'daki bir space'e çevrilirse satır kalkar.
- **Menü:** satır bir seçicidir (▾); tıklanınca altında menü açılır: **Everyone in Acme** (kısıtlı klasörde Everyone who sees Finance), **Only you** ve **Only these people…**. Only you tek tıktır; Only these people… 3.1'deki pencereyi açar. Telefonda Access satırına dokununca Access sheet'i açılır, Only you orada üç seçenekten biridir.
- **Önce:** "Everyone in Acme · All 6 people". Seçilen klasör kısıtlıysa "Everyone who sees Finance", yanında o klasörü görenlerin yüzleri ve adları ("Deniz Ak and you").
- **Only these people…:** 3.1'deki pencereyi açar. Öğe henüz kimseye görünmediği için Gets access, Loses access ve uyarı yoktur; Save yerine **Done**, Create'e döner. Oluşturan kişi kurandır ("Set this up").
- **Seçilince:** satır kimlerin göreceğini söyler: kilit ve "Only you · No one else sees it", ya da kilit, "Only these people", yüzler ve adlar ("You and Deniz Ak").
- **New folder:** kenar çubuğunda New folder here ile açılan ad satırının altında küçük bir satır: "Everyone in Acme ▾", seçilince kilit ve "Only you ▾" ya da "You and Deniz Ak ▾". Kenar çubuğu dar olduğu için ayrı bir Change… yoktur; satırın kendisi tıklanınca Create'teki menü açılır. Telefonda klasör sayfasının başındaki ad satırının altında aynısı, yanında Change….
- **New app:** sihirbazın App adımında Name ve In'in altında **Access**, Create'teki gibi menüyle ("Who sees Sales desk and everything set up in it."). Özette uygulamanın adı ve yerinin yanında kimlerin göreceği: kilit ve "You and Deniz Ak". Telefonda App sheet'inde Access satırı, özette aynısı. Kısıt uygulamanın klasörüne kurulur; içinde kurulan her şey onu taşır.
- Yeni bir klasör ya da uygulama da kısıtıyla açılır (5.4); adı bir an bile herkese görünmez.

## 4. Sunucu

### 4.1 Tablolar (yeni göç)

```sql
access        (space_id, key TEXT,          -- kısıtlanan dosya ya da klasör, keyOf(path)
               path TEXT,
               set_by TEXT,                 -- kuran, hep bir kişi
               set_at INTEGER,
               PK (space_id, key))

access_grants (space_id, key, kind TEXT,    -- 'person'; 'group' Gruplar gelince (sonraya kalanlar)
               id TEXT,                     -- hesap ya da grup kimliği
               added_by, added_at,
               PK (space_id, key, kind, id))

entries.seen_by TEXT                        -- yeni sütun: silinen ya da taşınan kısıtlı bir öğenin satırında, o an onu görenlerin hesapları (4.3); başka satırlarda NULL

hidden        (space_id, account_id, seq INTEGER, path TEXT)   -- bir kişinin görmesi biten yollar
               INDEX (space_id, account_id, seq)

uses          (space_id, key,               -- _attachments/ altındaki ek ya da çöpteki bir öğe
               by_key,                      -- eki kullanan not, liste, pano, kayıt ya da çöpteki görev ve kart; öğenin geldiği yer; '' = herkes
               PK (space_id, key, by_key))
```

### 4.2 Görünürlük

`View`, bir kişinin bir space'te neyi gördüğünü söyler: `sees(path)`. Kişi, yolun kendisinin ve üst klasörlerinin `access` satırlarının hepsinde listede olmalıdır (Gruplar gelince, üyesi olduğu bir grupla da). Owner ve Admin için ayrık bir kural yoktur (2.7). Bir space'in kuralları ve grupları azdır; istek başında bir kez okunur.

`_attachments/` altındaki bir ek ve çöpteki bir öğe (`.scrawl/trash/` altındaki doğrudan dosya ya da klasör) için `sees`, `uses`'a bakar (2.5). Bu yalnız space'te bir kısıt varken yapılır; kısıt yokken herkes her şeyi görür:

- `file_key`'i boş bir satırı varsa herkes görür.
- Yoksa kullananlardan birini gören görür.
- Hiç satırı yoksa yalnız yükleyen (`entries.author_id`) görür.

Sunucu bir not, görev listesi, pano ya da koleksiyon kaydı yazılınca, taşınınca ya da silinince içindeki `_attachments/` linklerini okur ve o dosyanın satırlarını yeniler. Linkleri Files ekranının kullandığı aynı koddan alır (core'daki `usesUnder` ve `filesIn`: notun ve kaydın metni, kartın açıklaması, ekleri ve yorumları, görevin açıklaması); ayrı bir kopya yazılmaz, böylece sonra gelen bir türü Files ekranı tanıdığı an yetki de tanır. Kaçan bir kullanım eki onu kullananların cihazından siler; bu yüzden testler her türü dener (8.1). Yalnız içinde `_attachments` geçen dosyalar okunur. Çöpteki görev, bölüm ve kart dosyaları da kullanan sayılır. Göçte o an hiçbir yerde kullanılmayan her ek ve çöp dizininde satırı olmayan her çöp öğesi için `by_key`'i boş bir satır yazılır; ek bir yerde kullanılınca bu satır silinir.

Çöpteki bir öğe, geldiği yeri (`from`) görene görünür; çöp dizini yazılınca her satır `uses`'a öğe ve geldiği yer olarak girer. Bir şey çöpe taşınınca bu satır dizinden önce, taşımayla birlikte yazılır. Bu yüzden öğe çöpe giderken öğenin ya da üst klasörlerinin listesinin bir kopyası öğeye yazılmaz: Finance'ın listesi sonra değişince çöpteki notu da yeni listedekiler görür. Öğenin kendi kısıtı onunla gider. Böylece yeni dosya olarak gönderilen görev, bölüm ve kart ile değişip aynı turda çöpe atılan not da sızmaz: satırı gelene kadar yalnız gönderen görür, satırı önce geldiyse kısıtıyla gelir.

Görünürlüğü değiştiren bir şey olunca (liste, kısıt, taşıma, ekin kullanıldığı yer) etkilenen yollar için kimin gördüğü önce ve sonra hesaplanır:

- Görmesi biten her kişi için `hidden`'a yolun bir satırı yazılır, space'in yeni `seq`'iyle. Klasörse tek satırdır, klasörün yolu.
- Görmeye başlayanlar için o yolun `entries` satırları yeni `seq` alır (klasörse içindeki her şeyinki), böylece değişiklik listelerine yeniden girer. Yalnız `seq` değişir; yazar ve zaman aynı kalır (bugünkü `put()` ikisini de yeniden yazar, bunun için ayrı bir güncelleme kullanılır). Zaten görenlerin cihazı aynı etiketi görür ve hiçbir şey indirmez.
- Bir yol bir kişiye yeniden gösterilince o kişinin bu yoldaki eski `hidden` satırları silinir.
- `hidden` satırları başka türlü silinmez. Küçüktürler ve uzun süre sonra dönen bir cihaz da onları almalıdır.
- Aynı yol yeniden kullanılabilir: Elif'ten gizlenen Finance silinir, sonra aynı adla herkese açık yeni bir Finance açılır. Sıra `seq`'tir: eski `hidden` satırı yeni Finance'tan öncedir ve motor bir sayfadaki `hidden`'ı `changed`'dan önce uygular (5.1); Elif'in cihazı önce eski kopyayı siler, sonra yenisini indirir.
- Görünürlüğü değiştirenler: liste, kısıt, taşıma, ekin kullanıldığı yer, space'ten çıkarma; Gruplar gelince gruptan çıkarma ve gruba ekleme de. Rol değişikliği görünürlüğü değiştirmez, çünkü Owner ve Admin listede değilse görmez. Bu hesap tek yerde yazılır, hepsi onu çağırır.

### 4.3 Değişiklik listesi

`changes` kişiye göre süzülür:

- `changed` ve `removed`'da yalnız kişinin gördükleri yer alır. Sayfa süzülmeden önce dolar ve imleç süzülmemiş satırlarla ilerler; bu yüzden bir sayfa boş gelebilir, `more` ile devam edilir.
- Yeni bir alan, `hidden: string[]`: kişinin imleçten sonraki `hidden` satırları.
- Tam listede (imleç yok ya da `full`) kişinin bugün görmediği yollardaki bütün `hidden` satırları gelir. Bugün motor tam listede olmayan her şeyi silinmiş sayıp çöpe atar (`engine.ts`, `startCursor === null || listing.full`); `hidden` gelmezse görmesi biten şey çöpe giderdi.
- Kısıtlı bir öğe silinince ya da taşınınca, eski yolunun silinme satırı o an onu görenleri `entries.seen_by`'da taşır; `removed` bu satırı yalnız onlara verir. Silinme satırları hiç silinmediği için (`oldest_seq` bugün ilerlemiyor) iz de kalıcıdır; ayrı bir süre yoktur.

### 4.4 Dosya istekleri

| İstek | Görmediği bir yolda |
|---|---|
| `read` | 404 `no-file`, yokmuş gibi |
| `move`'un `from`'u, `remove` | 412, yokmuş gibi |
| `write`, `mkdir`, `move`'un `to`'su | 403 `no-access` kişi o yolu daha önce görüyorduysa (`hidden`'da satırı var), yoksa 403 `taken` |

**Klasör silmek:** bugün bir klasörü silmek içindeki her şeyi siler (`files.ts`, `remove`), `?empty=1` de yalnız dosyaları sayar. İkisi de kişinin görmediğine dokunmaz: kişi yalnız gördüklerini siler. İçinde görmediği bir şey kalan klasör silinmez; satırı yeni `seq` alır ve kişinin cihazına boş olarak geri gelir. Ajanın klasör silmesi de aynı yoldan geçer.

**Kısıtıyla oluşturmak (3.4):** yeni bir dosya (`write`, `If-None-Match: *`) `Scrawl-Access` başlığıyla, yeni bir klasör (`mkdir`) gövdesinde `access` ile kişilerin hesap kimliklerini taşıyabilir. Sunucu öğeyi ve kısıtını tek işlemde yazar; isteği atan kurandır ve listede olmalıdır, listedekiler 4.7'deki gibi denetlenir. Öğe değişiklik listelerine kısıtıyla birlikte girer, kimseye kısıtsız görünmez. CORS'un izinli başlıklarına `Scrawl-Access` eklenir.

Taşımada kısıt öğeyle gider (2.3): `access` satırları yeni yola geçer. Üst klasörlerden gelip hedefte olmayan kısıtlar, listelerinin kesişimiyle dosyanın kendi satırı olarak yazılır. Hedefteki kısıtlar zaten en az bu kadar darsa bu satır yazılmaz.

### 4.5 Klasör taşıma

Yeni istek: `POST /spaces/:id/move-dir { from, to }`. Klasör ve içindeki her şey tek işlemde taşınır; `access` satırlarının yolları da değişir.

Bu istek gerekli. Bugün motor bir klasörün adını sunucuda dosya dosya taşıyarak değiştirir. Böyle olunca klasörün kısıtı dosyalara tek tek geçer, ama yeni klasör kısıtsız kalır ve adı herkese görünür. Motor bir klasör taşımasını kendisi anlar (5.3). Ajanın `ServerFs`'i de klasörü bugün dosya dosya taşır (`agentfs.ts`, `move`); o da bu isteğin yaptığını çağırır.

### 4.6 Ad taşıyan ortak dosyalar

İki dosya, space'in bütün dosyalarının adlarını taşır:

- `.scrawl/trash/index.json`: çöpteki her şey, adı ve nereden geldiği (`name`, `from`).
- `.scrawl/created/<cihaz>.json`: her şeyin ne zaman açıldığı, küçük harfli yollarıyla.

İki yol vardı; 10 Aralık'ta a) seçildi (aşağıda, 14. bölüm 10. karar):

- **a) Kişiye göre süzmek.** Sunucu bu dosyaları her kişiye görmediği satırları çıkararak verir: çöp dizininde `.scrawl/trash/<name>`'i görmediği satırlar, `created`'da yolunu görmediği satırlar. Kişi dosyayı geri yazınca sunucu, onun görmediği satırları sakladığı halden alıp yerine koyar. Etiket, kişinin gördüğü halin özetidir; `If-Match` onunla karşılaştırılır. Kişinin görünürlüğü değişince bu iki dosyanın satırları da yeni `seq` alır ve cihaz yeni halini indirir. Çöp dizini kayıt kayıt birleştiği için (`mergeTrash`) motor bunu bugünkü birleştirmeyle alır. Dosya biçimi değişmez; ama sunucu bir dosyayı kişiye göre yeniden yazar, işin en kırılgan yeri burasıdır.
- **b) Her kısıtın kendi alanı.** Kısıtlı bir öğenin çöp satırı, açılış zamanı ve ekleri kısıtın kendi klasöründe durur (örneğin `.scrawl/r/<id>/trash/`, `_attachments/r-<id>/`); yol kuralları geri kalanını yapar, sunucu dosya yeniden yazmaz. Ama dosya biçimi üç istemcide ve OneDrive'da değişir, bir öğe kısıtlanınca ekleri taşınıp linkleri yeniden yazılır.

**Seçilen: a).** Sunucu, kişinin gördüğü hali kendi yazar; dosya biçimi değişmez:

- Çöp dizininde bir satır, kişi `.scrawl/trash/<name>`'i görüyorsa görünür; öğe de geldiği yeri görene görünür (4.2). `created`'da bir satır, kişi yolu görüyorsa görünür. Silinmiş ya da taşınmış kısıtlı bir yolun satırı, o an onu görenlere görünür (`entries.seen_by`). Bu yüzden space'te kısıt kalmasa da böyle bir satır kaldıkça süzme sürer.
- Kişinin etiketi, gördüğü halin özetidir; bu hal sunucuda blob olarak tutulur, okuma onu verir. Kişi her şeyi görüyorsa dosyanın kendisi ve etiketi verilir.
- Kişi dosyayı geri yazınca, yazdığından yalnız gördüğü satırlar alınır, görmediği satırlar sunucudaki halden eklenir. `If-Match` kişinin etiketiyle karşılaştırılır.
- Birinin görmesi değişince (kısıt, liste, taşıma, ekin kullanıldığı yer) bu dosyaların satırları yeni `seq` alır; cihaz kendi halini yeniden alır, motor bunu birleştirir. Çöp dizini `mergeTrash` ile, `created` dosyaları yeni bir birleştirmeyle (`created`) satır satır birleşir.
- Deneme: iki cihazlı test. Elif'in yeni çöp dizini, sunucuda Deniz'in görmediği satırıyla birleşti; ikisinin satırı da kaldı, Elif'in cihazına Finance'tan bir şey inmedi, Finance'ın listesine eklenince hepsi geldi.

Space'in diğer ortak dosyaları (`people.json`, `labels.json`, `agents.json`, `space.json`) dosya adı taşımaz. `.scrawl/seen/` dosyalarının anahtarları kimliktir (kartın, görevin ve satırın kimliği), ad taşımaz. `.scrawl/settings/` kişisel space'tedir. `favorites.json`, `filters.json`, `quick-notes.json` ve `calendars.json` kişisel space'tedir ve kişinin kendisinindir.

### 4.7 Yetki istekleri

| İstek | Ne yapar |
|---|---|
| `GET /spaces/:id/access` | Kişinin gördüğü kısıtlı dosya ve klasörler: `[{ path, kind, people, by, at }]` |
| `PUT /spaces/:id/access` `{ path, people }` | Kısıt kurar ya da listeyi değiştirir. Yalnız o şeyi gören, Owner ya da Admin yapabilir; Owner ve Admin onu görmeseler de. Kuran, kısıtı kuran kişidir ve listede kalır. Listedekiler space'in üyesi olmalı ve o şeyin bulunduğu yeri görmelidir. Kuranı listeden çıkaran Owner ya da Admin değilse 403 `set-by`. Owner ya da Admin kendini eklerse listedekilere bildirim gider (2.7) |
| `DELETE /spaces/:id/access?path=` | Kısıtı kaldırır. Yalnız kuran, onu gören space Manager'ı, Owner ya da Admin; başkası 403 `set-by` |
| `GET /server/restricted` | Yalnız Owner ve Admin: üyesi oldukları space'lerdeki bütün kısıtlar, görmeseler de: `[{ space, path, kind, people, by, at }]` (3.5) |

Kişisel space'te hepsi 403 `personal` döner. Space'ten çıkarılan kişi bütün listelerden de çıkar. `GET /server` yeni `access: true` alanını verir; Access… yalnız bunu söyleyen sunucularda görünür. Göç, space'i silerken temizlenen tablolara (`spaces.ts`, `drop`) yeni tabloları ekler; üye çıkarmak `access_grants`'ı da temizler.

### 4.8 Canlı kanal

`changed`, bir değişikliği yalnız değişen yollardan birini gören ya da yeni bir `hidden` satırı alan kişilere söyler; kimse göremediği yerdeki bir değişikliği duymaz. Bugün `onChange(space, seq)` yol taşımıyor (`files.ts`); değişen yollar ona eklenir. Kısıt değişince onu görenlere `{ type: 'access', space }` gider ve uygulama kilitleri yeniden okur.

### 4.9 Ajan

`ServerFs` kişinin `View`'uyla kurulur: `list`, `stat` ve okuma, kişinin görmediğini yok sayar; görmediği bir ada yazmak "This name is taken in this space" diye reddedilir. Birleştirmede yeniden okuma da (`agentfs.ts`) `View`'dan geçer. Her yerdeki görevler ve kartlar gibi space'ler arası sorgular da aynı `ServerFs`'ten geçtiği için süzülür. Ajan kişinin gördüğünden fazlasını göremez (`design/agent.md`). Kısıtları bilmez ve değiştirmez; yetki için bir aracı yoktur.

### 4.10 Dosyaları okuyan öbür sunucu işleri

Ekim'den sonra gelen bu işler space'in dosyalarını okur; her biri kişinin `View`'una bakar:

- **Bildirimler** (`notices.ts`): mention, atama ve kolon bildirimi bugün space'in her üyesine gider. Yalnız panoyu ya da listeyi görene gider; görmeyen anılsa da haber almaz.
- **Sabah özeti ve saatli görev** (`due.ts`, `filesOf`): kişinin space'lerindeki bütün pano ve listeleri okur. Yalnız gördüklerini okur; kısıtlanmadan önce ona atanmış bir görev de artık söylenmez.
- **Ajanı uyandırmak** (`wake.ts`): yalnız sahibinin kendi yazdığı uyandırır, sahibi de onu görüyordur. Gönderirken bir kez daha `sees` bakılır.
- **Chat'teki chip** (`chat.ts`): chip, mesajın içinde adıyla bir linktir; adı odadaki herkese, push'a, aramaya ve dışa aktarmaya gider. Bu kabul edilen bir açıktır (7. bölüm); görmeyende chip açılmaz, "No access" der.
- **Space'i silmek** (Manager): içindeki her şeyi siler, Manager'ın görmediklerini de; bugünkü gibi.
- **Dışa aktarma ve yedek** (`export.ts`, `backup.ts`): sunucuyu kuranın komutlarıdır, her şeyi verir (7. bölüm).
- Toplantılar, aramalar, misafirler ve link kartları space dosyası okumaz.

## 5. Sync motoru

### 5.1 `hidden`

`RemoteChanges`'e `hidden?: string[]` eklenir. Motor bunları silme gibi işlemez:

- Yereldeki dosya doğrudan silinir, çöpe gitmez. Klasörse altındaki her şey silinir, gönderilmemiş olanlar da.
- Dosyanın kaydı, `sync-base/` kopyası, `sync-away.json` satırı ve `.scrawl/history/` altındaki geçmişi de silinir. Bu cihaza inmemiş büyük bir ekse kaydı düşer.
- Rapora yeni bir liste girer: `hidden`. Sync paneli 2.4'teki satırı buradan yazar.
- Aynı yol `removed`'da da gelirse `hidden` sayılır.
- Bir sayfadaki `hidden`, `changed`'dan önce uygulanır (4.2, aynı yolun yeniden kullanılması).
- Tam listede `hidden`, listede olmayanı silinmiş sayma adımından önce uygulanır; bu yollar çöpe gitmez.
- Motor yalnız sunucunun adıyla söylediği yolları siler. Bir `View` hatası gönderilmemiş işi kaybettirir; bu yüzden en çok test buradadır (8).

### 5.2 `RemoteForbidden`

Yeni hata `RemoteForbidden(path, why)`: `ServerRemote` 403 `taken`'ı ve `no-access`'i buna çevirir. Bugün `RemoteConflict` dışındaki her hata turu bitirir (`engine.ts`, `attempt`); bu hatayı da turu durdurmadan almak gerekir:

- `taken`: dosya kendiliğinden yeniden adlandırılır ("Plan 2.md"), linkler izler ve yeni adla gönderilir; Done'da nedeniyle görünür (2.6). Bugünkü `name` işi (`refuseNames`) adı yalnız söyler, yeniden adlandırmaz; bu yeni iştir.
- `no-access`: cihaz, görmesi biten bir yere `hidden` gelmeden yazmaya çalışmıştır. Dosya bu turda bırakılır; sonraki turda `hidden` gelir ve dosya silinir.

### 5.3 Klasör taşıma

`RemoteStore`'a isteğe bağlı `moveDir?(from, to)` eklenir. Motor dosya taşımalarına bakmadan önce şuna bakar: bu cihazda bir klasör gitmiş, yeni bir klasör gelmiş ve eskisindeki her kayıtlı dosya yenisinde aynı göreli yolla duruyorsa bu bir klasör taşımasıdır. Sunucuya tek bir `moveDir` gider; içeriği değişen dosyalar sonra bugünkü gibi yüklenir. Sağlayıcıda `moveDir` yoksa (bugün OneDrive'da yok) dosyalar tek tek taşınır. Öbür cihazlar bunu bugünkü gibi dosya dosya taşıma olarak görür.

### 5.4 Kısıtıyla oluşturulan öğe

Create'te Only these people seçilince (3.4) öğe sunucuya kısıtıyla birlikte gitmelidir; önce dosya gidip kısıt sonra gelirse arada başkasının cihazına inebilir.

- Uygulama öğeyi yazarken kısıtını cihaza özel `.scrawl/sync-access.json`'a koyar: yol ve kişiler. Dosya `DEVICE_ONLY`'e eklenir. Create'ten, New folder satırından ve New app'ten gelen kısıtların hepsi buradan gider; yeni bir klasörde ve uygulamada kısıt klasöre kurulur.
- Motor yüklemeden önce bu listeye bakar. Bekleyen bir dosyanın ilk yazımı kısıtı taşır (`write`'a isteğe bağlı `access`); bekleyen bir klasör (koleksiyon) içindekilerden önce kısıtıyla açılır (`mkdir`'e `access`). İçindekiler ondan sonra gider; yoksa ilk dosya klasörü kısıtsız açardı.
- Sunucu kabul edince satır listeden düşer. Reddederse (adı alınmış) dosya 5.2'deki gibi yeniden adlandırılır; satır yeni yola geçer ve öğe yine kısıtıyla gider.
- Cihaz çevrimdışıyken oluşturulan öğe de böyle bekler ve kısıtıyla gider.
- `access`'i yalnız `ServerRemote` kullanır; OneDrive'da Create'te Access yoktur.

## 6. Eski sürümler

- Sync seviyesi bir artar (`SYNC_LEVEL` ve sunucunun `MIN_SYNC_LEVEL`'ı, `design/sync-gate.md`). Eski uygulama bu sunucudaki space'lerde sync yapmaz ve güncelleme ister; görmesi biten bir şeyi çöpüne taşıyıp orada bırakamaz. `hidden`'ı `removed`'da da göndermek gerekmez.
- Sunucu, web ve masaüstü aynı gün yayınlanır; web kendiliğinden, masaüstü güncellemeyle yenilenir.

## 7. Güvenlik: ne kapanır, ne kalır

Kapananlar: değişiklik listesi, okuma, yazma, çöp, ortak dosyalar, ekler, canlı kanal, ajan, taşıyarak açığa çıkarma.

Kalanlar:

- Aynı adı kullanmaya çalışan kişi, orada göremediği bir şey olduğunu öğrenir (2.6).
- Kapalı bir cihazdaki kopya, cihaz bağlanana kadar durur (2.4). Erişim varken kopyalanan, dışa aktarılan ya da ekran görüntüsü alınan şey geri alınamaz.
- Herkese açık bir nottaki, kısıtlı bir nota giden link ve link metni görünür; link açılmaz.
- Chat'te kısıtlı bir dosyanın chip'i adıyla görünür; görmeyende açılmaz, "No access" der (4.10).
- Owner ve Admin, sunucunun sayfasında kısıtlı şeylerin adını ve listesini görür, içini görmez (2.7).
- Sunucunun sahibi diskteki her şeye ulaşır (`design/spaces.md`); `scrawl-server export` her şeyi verir.

## 8. Testler

### 8.1 Sunucu

- Süzme: `changes` (imleçli ve tam liste, sayfa sayfa), okuma, `listDir`; iç içe kısıt. Her dosya isteği için görmeyenin aldığı cevap, yol yokken alınanla aynıdır.
- Owner ve Admin: listede değilse görmez, cihazına inmez; `GET /server/restricted` görmediklerini de verir, Member'a 403; kendini ekleyince görür ve listedekilere bildirim gider.
- `hidden`: listeden çıkarma, kısıt kurma, kısıtlı bir yere taşıma, space'ten çıkarma; klasör tek satır olarak gelir; yeniden gösterilince `hidden` satırı düşer; gösterilen satırlar yeni `seq` alır, yazarı ve zamanı değişmez, zaten görenin cihazında indirilecek bir şey çıkmaz; tam listede bugün görmediği yolların `hidden`'ı gelir.
- Aynı yolun yeniden kullanılması: gizlenen Finance silinip aynı adla açık bir Finance açılınca, eski imleçle dönen cihaz önce eskisini siler, sonra yenisini alır.
- Dosya istekleri: görmediği ada yazmak 403 `taken`, görmesi biten yere yazmak 403 `no-access`; okuma ve silme, yol yokmuş gibi davranır; görmediği bir şey içeren klasörü silmek yalnız gördüklerini siler, `?empty=1` görmediği boş klasörü silmez.
- Taşıma: kısıt öğeyle gider; daha kısıtlı bir yere taşıma; çöpe atma ve çöpten geri alma; `move-dir` kısıtları taşır; silinen bir öğenin eski yolu, o an onu görmeyene hiç gitmez.
- Kuran: başkası çıkaramaz, Owner ve Admin çıkarır; kısıtı gören Manager kaldırır, Member kaldıramaz; listedekiler üye olmalıdır; kişisel space'te 403.
- Öbür işler (4.10): görmeyen anılınca ya da ona atanınca bildirim almaz; sabah özeti ve saatli görev görmediği listeden söylemez; ajanın klasör silmesi ve taşıması görmediğine dokunmaz; space'ler arası sorgular süzülür.
- Ortak dosyalar: çöp dizini ve `created` kişiye göre süzülür; geri yazılınca kişinin görmediği satırlar kalır; `If-Match` kişinin gördüğü halin etiketiyle karşılaştırılır.
- Ekler: her tür kullanım denenir (notun ve kaydın metni, kartın açıklaması, ekleri ve yorumları, görevin açıklaması); kısıtlı bir notun eki onu görmeyene gitmez; herkese açık bir notta da kullanılan ek herkese görünür; kullanılmayan yeni ek yalnız yükleyene görünür; geçişte kullanılmayanlar açık kalır, ilk kullanımda kurala girer; not kısıtlanınca, ek linki eklenince ya da çıkarılınca ekin görünürlüğü değişir; ek, nottan önce gönderilse de arada başkasına inmez.
- Kısıtıyla oluşturmak: dosya ve klasör kısıtıyla tek işlemde açılır, kimsenin değişiklik listesine kısıtsız girmez; isteği atan listede değilse ya da listede üye olmayan biri varsa reddedilir.
- Canlı kanal: göremeyen haber almaz.
- Ajan: `ServerFs` kişinin görmediğini görmez, oraya yazamaz.

### 8.2 Motor

- `hidden`: dosya ve klasör doğrudan silinir, çöpe gitmez; değişmiş ve gönderilmemiş olan da silinir; taban, geçmiş ve `away` kaydı gider; `removed`'da da gelen yol `hidden` sayılır; tam listede `hidden` gelen yol çöpe gitmez; aynı sayfada `hidden` `changed`'dan önce uygulanır.
- `RemoteForbidden`: tur durmaz; `taken`'da dosya yeniden adlandırılıp gönderilir, linkler izler, raporda görünür; `no-access`'te dosya bırakılır, sonraki turda silinir.
- Çevrimdışı dönen cihaz: görmesi biten bir dosyada yaptığı değişiklik gönderilmez, dosya silinir.
- Klasör taşıma: tek `moveDir` gider; içinde değişen dosya taşımadan sonra yüklenir; `moveDir`'i olmayan sağlayıcıda dosyalar tek tek taşınır.
- Kısıtıyla oluşturulan öğe: not kısıtıyla gider; koleksiyonda, yeni klasörde ve New app'in klasöründe önce klasör kısıtıyla açılır, içindekiler sonra; çevrimdışı oluşturulan sonra kısıtıyla gider; sunucu reddederse dosya ve bekleyen kısıt cihazda kalır.
- Sözleşme: `ServerRemote`, test içinde açılan bir sunucuya karşı iki hesapla, biri görür öbürü görmez. Kısıt kurulunca, kaldırılınca ve taşınınca iki cihaz da doğru halde kalır.

### 8.3 Elle (bitti ölçütü)

İki hesap, masaüstü ve web: Finance kısıtlanınca öbür hesapta saniyeler içinde kaybolur; kişi listeye geri eklenince gelir; Finance'tan çöpe atılan bir not öbür hesabın çöpünde görünmez; Finance'ın adı değişince kısıt sürer; Finance'taki bir notun eki öbür hesapta görünmez; Create'te Only these people ile oluşturulan not öbür hesapta hiç görünmez, telefonda çevrimdışı oluşturulsa da.

## 9. Dilimler

Gruplar 10 Aralık'ta sonraya bırakıldı; bu aşama yalnız kişilerle yapılır. Gruplar gelince yetkiye ne eklendiği `design/groups.md` 8. bölümde: grup üyeliği sunucuda bir tablodur, sync olan bir dosya değil; birini gruptan çıkarmak "Loses access" uyarısıyla olur.

1. **Sunucu:** tablolar, `View`, süzme, `hidden` ve yeniden numaralama, dosya istekleri ve klasör silme, kısıtıyla oluşturmak, taşımada kısıt, `move-dir`, yetki istekleri ve `GET /server/restricted`, canlı kanal, ajan, dosyaları okuyan öbür işler (4.10). Kural satırı yokken hiçbir şey değişmez.
2. **Motor:** `hidden` (tam liste ve sıra dahil), `RemoteForbidden` ve yeniden adlandırma, klasör taşıma, kısıtıyla oluşturulan öğe, sync seviyesi.
3. **Ortak dosyalar ve ekler:** önce 4.6'daki iki yol için küçük bir deneme. Ekranlardan önce biter, yoksa adlar sızar.
4. **Uygulama:** Access penceresi (masaüstü ve telefon), Create'te, New folder satırında ve New app'te Access, kilit, sync panelindeki satırlar, sunucunun sayfasında Restricted. Mockup 24 Ekim'de onaylandı; 10 Aralık'ta değişenler (Access penceresinde Owner ve Admin satırı, ad çakışmasının metni, Restricted bölümü) mockup'a çizildi ve 10 Aralık'ta onaylandı.

Sunucu, web ve masaüstü birlikte yayınlanır (6. bölüm).

## 10. Bu işte olmayanlar

- Salt okunur; sonra da gelmeyecek (11. bölüm, 9. karar; 10 Aralık'ta yeniden konuşuldu, 14. bölüm 7. karar).
- Kartı, görevi ya da koleksiyon kaydını tek başına kısıtlamak (11. bölüm, 2. ve 3. kararlar).
- Kilit, yani "yalnız ben değiştireyim" (11. bölüm, 6. karar).
- OneDrive'daki space'ler ve kişisel space (1. bölüm).
- Ajanın yetki değiştirmesi (12. bölüm, 4. karar).

## 11. Verilen kararlar (24 Ekim 2026)

1. Yetki space'in içinde, yola göre. Yetkili klasörü ayrı bir sync birimi yapmak seçilmedi, çünkü yalnız klasöre yetki verilebiliyordu.
2. Dosyaya ve klasöre yetki verilir; pano ve görev listesi bütün olarak.
3. Koleksiyonda tek bir kayıt kısıtlanmaz.
4. Erişimi olmayan kişi hiçbir şey görmez, adı da.
5. Kısıtı kuran kurar; sonra onu gören herkes ve Owner, Admin düzenler.
6. Kuranı yalnız Owner ve Admin çıkarır; kilit yok.
7. Owner ve Admin kısıtlı her şeyi her zaman görür. (10 Aralık'ta değişti: listede değilse görmezler, 14. bölüm 8. karar.)
8. Görmesi biten dosya cihazdan doğrudan silinir, gönderilmemiş değişikliğiyle birlikte.
9. Salt okunur yok ve hiç olmayacak; PLAN'ın Sonraya kalanlarından da çıkarıldı.
10. 12. bölümdeki dört karar önerildiği gibi (her birinde a) onaylandı: ekleri sunucu, onları kullananlardan çıkarır; Owner ve Admin üyesi oldukları space'lerde görür; kısıtı kuran, Owner ve Admin kaldırır; ajan yetki değiştirmez. (10 Aralık'ta ikincisi ve üçüncüsü değişti: 14. bölüm 4. ve 8. kararlar.)
11. Mockup onaylandı: Access… Move to… ve Rename'den sonra; uyarı yalnız biri erişimi kaybedince, kimin kaybettiğini adıyla söyler; satırlarda Gets access ve Loses access; Owner ve Admin adlarıyla; kişilerin sırası açıldığındaki hal; Cancel ve Save, dışarı tıklamak kaydetmez; ad çakışmasının metni; sync panelinde Removed from this device grubu. (10 Aralık'ta Owner ve Admin satırı ile ad çakışmasının metni değişti: 3.1, 2.6.)
12. Create'te Access (mockup onaylı): Folder'ın altında, önce Everyone (kısıtlı klasörde onu görenler); Change… aynı pencere, Done ile Create'e döner; kısıtlı oluşturulan öğe sunucuya kısıtıyla aynı istekte gider.
13. New folder satırında ve New app'te de Access (mockup onaylı): kenar çubuğunda ad satırının altında "Everyone in Acme ▾", telefonda Change…; New app'in App adımında Access, özette kimlerin göreceği.

## 12. Onayına sunulan kararlar

24 Ekim 2026: dördü de önerildiği gibi onaylandı.

### 1. Ekler nasıl kısıtlanır

**a) Sunucu, eki kullananlardan çıkarır. (Önerim)** Bir not, görev listesi, pano ya da kayıt yazılınca sunucu içindeki `_attachments/` linklerini okur (core'daki `filesIn`, Files ekranının kullandığı) ve `attachment_uses (space_id, attachment_key, file_key)` tablosunu günceller. Ek, onu kullananlardan en az birini görene görünür; çöpteki kullananlar da sayılır. Henüz hiçbir yerde kullanılmayan yeni bir ek yalnız yükleyene ve Owner, Admin'e görünür, çünkü uygulama eki nottan önce gönderir ve arada bir başkasının cihazına inmemelidir. Bugün kullanılmayan ekler geçişte herkese açık kalır; kimsenin cihazından bir şey silinmez.

- Artısı: kullanıcının bir şey yapması gerekmez. Ajanın ya da başka bir programın eklediği ek de doğru kısıtlanır. Kural tek yerde, sunucuda.
- Eksisi: sunucu yazılan her notu okur. Yalnız `_attachments` geçenleri okur ve bunlar küçük dosyalardır.

**b) Uygulama eki notla birlikte kısıtlar.** Kısıtlı bir nota ek eklenince ya da bir not kısıtlanınca uygulama eklerine de aynı kısıtı kurar.

- Artısı: sunucu dosyaların içini okumaz.
- Eksisi: kural üç istemcide ve ajanda ayrı ayrı yazılır. Ek nottan önce gittiği için kısa bir süre herkese görünür. Başka bir programın eklediği ek açık kalır.

### 2. Owner ve Admin nerede görür

**a) Üyesi oldukları space'lerde. (Önerim)** Owner ve Admin bu space'lerdeki kısıtlı her şeyi görür ve listesini düzenler. Üyesi olmadıkları bir space'e bugünkü gibi girmezler; kişisel space'leri görmezler. "Herkes yalnız davet edildiği space'leri görür" kuralı (`design/server.md` 11, 2. karar) aynen kalır.

**b) Ayrıca sunucunun sayfasında.** a'ya ek olarak, Settings › Servers'taki sunucu sayfasında, üyesi olmadıkları space'lerdeki kısıtlı dosya ve klasörlerin adları ve listeleri de görünür ve oradan düzenlenir; içleri açılmaz.

### 3. Kısıtı kim kaldırır

Kısıtı kaldırmak, o şeyi space'teki herkese açmak demektir.

**a) Kuran, Owner ve Admin. (Önerim)** Kuranın korunmasıyla aynı mantık: listeyi düzenleyen biri, kuranın kurduğunu tek bir hareketle bozamaz. Google Drive'da da bir klasörü kısıtlamak My Drive'da owner'ın, shared drive'da Manager'ın işidir.

**b) Onu gören herkes.**

### 4. Ajan yetki değiştirebilir mi

**a) Bu işte hayır. (Önerim)** Ajan kişinin gördüğünü görür, ama kısıtları bilmez ve değiştirmez. Birinin cihazlarından bir şeyi silecek bir işi bir ajan yanlışlıkla yapmamalı. PLAN'da "ajan için ince yetkiler" de sonraya kalanlar arasında.

**b) Evet.** `save_access` gibi yeni bir araçla. Araç sayısı artar; ajan tasarımında araç sayısının az kalması isteniyor.

## 13. PLAN'da değişenler (24 Ekim 2026)

- 6. Aşamalar: yeni **20 Dosya ve klasör yetkisi**, Mesajlaşma 19'da kaldı (o sırada başlamıştı); Dropbox, S3 ve GitHub 21, Google Drive 22, Mobil 23 oldu. Sync sağlayıcıları satırı ve native iOS'un geçtiği iki yer de buna göre.
- 5.5, Roller: dosya ve klasör yetkisinin kuralları eklendi; "Salt okunur üye yoktur." cümlesi kaldı. Ücretli özellik yok maddesinde ince yetkilerin yerine 20. aşama.
- Sonraya kalanlar: "sunucuda ince yetkiler" maddesi çıktı; salt okunur üye hiç olmayacak.
- `design/server.md` 1 ve `design/collection-apps.md` 1 bu belgeyi gösterir.

## 14. Verilen kararlar (10 Aralık 2026)

Taslak Fable'la yeniden incelendi: biri taslağı görmeden sıfırdan tasarladı ve aynı yere çıktı, öbürü taslağı bugünkü koda karşı okudu. Koddan çıkan eksikler hata sayıldığı için karar sorulmadan eklendi (4.2, 4.3, 4.4, 4.10, 5.1, 6). 1–6, Claude'un önerileriydi; kullanıcı "önerilerin ok" diyerek toplu onayladı. 7 ve 8'i kullanıcı kendisi açtı.

1. Taslak baştan yazılmaz, eksikleriyle güncellenir.
2. İç içe kısıt kalır: Finance'ın içinde yalnız Deniz'in gördüğü bir Maaşlar notu olabilir (Fable ilk sürümde yasaklamayı önermişti).
3. Göremediği bir şeyle aynı adı kullanan kişinin dosyası kendiliğinden yeniden adlandırılıp gönderilir, sync panelinde söylenir (2.6, 5.2).
4. Kısıtı onu gören space Manager'ı da kaldırır (2.2).
5. Chat'teki chip'in adı görmeyene de görünür; kabul edilen bir açıktır, chip açılmaz (4.10, 7).
6. Çöp dizini ve `.scrawl/created` için kişiye göre süzmekle her kısıtın kendi alanı arasında, küçük bir denemeden sonra seçilir (4.6).
7. Salt okunur yok kalır. Kullanıcı gerekli olup olmadığını sordu; Claude'un önerisi kalmasıydı, onaylandı. Gerekçe: Scrawl'da katılmak da yazmaktır (yorum, görevi bitirmek, kartı taşımak panonun dosyasına yazar), salt okunur biri yorum bile yazamaz; her cihazda tam kopya olduğu için her ekranda üç istemcide salt okunur hal gerekirdi. "Yanlışlıkla bozulmasın" geçmiş ekranıyla, "müşteri baksın" link olarak paylaşmayla (Sonraya kalanlar) karşılanır.
8. Owner ve Admin kısıtlı şeyi listede değilse görmez, cihazlarına da inmez. Kullanıcı varsayılanda görmelerini sorun buldu; çözüm Claude'un önerisiydi, onaylandı: sunucunun sayfasında Restricted bölümünde adlarını ve listelerini görürler, oradan kendilerini ekler, listeyi düzenler ya da kısıtı kaldırırlar; kendilerini ekleyince listedekilere bildirim gider (2.7, 3.5). 11. bölümün 7. kararının yerini alır.
9. Yalnız kendine ayırmak kolay olsun (kullanıcının isteği: "sadece ben erişeyim biraz daha kolay olsun"). Claude'un önerisi, mockup'la onaylandı: Access penceresinde üçüncü seçenek **Only you** (People listesi kalkar), Create, New folder ve New app'te Access satırı bir menü, Only you orada tek tık (3.1, 3.4).
10. 3. dilimde Claude'un seçtikleri: çöp dizini ve `created` için a) kişiye göre süzmek (4.6). b) üç istemcide ve OneDrive'da biçim değiştirirdi, kısıtlanan öğenin eklerini taşıyıp linklerini yeniden yazardı. Ayrıca kullanılmayan ek yalnız yükleyene görünür kuralı Files'a konan dosyayı da kapsardı; Files'tan eklenen dosya "herkes görür" işaretiyle gider (2.5). Çöpteki öğe geldiği yerin bugünkü listesine bakar, listenin kopyasını almaz (4.2). Tablo, ekle birlikte çöpteki öğeleri de tuttuğu için `attachment_uses` yerine `uses` adını aldı.
