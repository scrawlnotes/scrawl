# Space'ler: kişisel ve paylaşılan (taslak)

8. ve 11. aşama. PLAN 4.1 (Ayarlar), 4.8, 4.9, 5.3, 5.4 ve 5.5'in bu işle ilgili kısmının teknik karşılığıdır. Durum: kararlar verildi (16 Ekim 2026, 9. bölüm); ekranlar `design/mockups.html`'de, "Kişisel ve paylaşılan space'ler" bölümünde ve güncellenen Spaces ve Sunucu görünümlerinde; dört dilim de yazıldı (ayrım, tek pencere, sunucuda kişisel space, taşıma), 5. bölümde yazılırken değişenler.

## 1. Kapsam

İki şey: kişisel space ile paylaşılan space'ler ekranda keskin ayrılır, ve kişisel space'in nerede sync olduğu tek bir akıştan seçilir. Kişisel space cihazda kalabilir, OneDrive'da ya da bir Scrawl sunucusunda sync olabilir; yeri sonradan değişebilir.

**Değişmeyenler:**
- Kişisel space tektir. İlk açılış hiçbir şey sormaz, kişisel space cihazda kurulur (PLAN 4.1).
- Paylaşılan space bir bulut klasöründe ya da bir sunucudadır; sync'siz açılmaz, yeri sonradan değişmez.
- Ad ve e-posta yalnız başkalarının seni gördüğü yerde sorulur: paylaşılan space'i OneDrive'da eklerken. Kişisel space'i bağlarken sorulmaz.
- Sync motorunun birleştirme kuralları, sunucunun dosya API'si ve canlı kanalı.

**Sonra:** Google Drive (15. aşama) iki akışta da bir yer daha olur.

## 2. Ekranlar

### 2.1 Settings › Spaces

Personal, Shared ve Servers, açıklama yazısı olmadan (30 Aralık):

- **Personal:** tek satır. Altında nerede sync olduğu: "Only on this device" (sağında Sync), "OneDrive · My files › Scrawl" ya da sunucunun adresi. Menüsü yoktur.
- **Shared:** başkalarıyla çalışılan space'ler, kenar çubuğu sırasıyla. Her satırın ··· menüsü bugünkü gibidir (Settings…, Move up, Move down, Remove from this device). Listenin son satırı Add space…

### 2.2 Kişisel space'in sayfası

Etiketi "Only you". Sırası: Name, sync, en altta Folder (On this computer; bu cihazdaki kopya, Change… ve Use default bugünkü gibi). People yoktur.

Sync üç halde:
- **Sync olmuyor:** "Only on this device. Sync it to have it on your other devices too.", altında Sync with: OneDrive ve Scrawl server. Biri seçilince pencere ilk adımı atlar, giriş ya da klasörler (sunucular ya da adres) hemen gelir; vazgeçince bu sayfaya dönülür. Giriş olmazsa pencere yerleri nedeniyle gösterir.
- **Sync oluyor:** Synced with: yer ve hesap, durum, Sync now; altında Move to another place… ve Stop syncing…
- **Başka cihaz taşıdı (2.7):** eski yer, sarı "Moved to <yer> on <cihaz> · syncing here stopped", Move this device too.

Move to another place… pencereyi ilk adımından açar (2.4). Stop syncing… sorar ve yalnız bu cihazı durdurur.

### 2.3 Paylaşılan space'in sayfası

Etiketi "Shared". Bugünkü gibi: Name, Folder, Sync (yer, durum, Sync now; Change… yoktur), People, sunucuda Invite…, en altta Remove from this device ve onu silebilene Delete space… (10).

### 2.4 Tek pencere

Bir pencere, iki kip, her adımda tek soru (30 Aralık; önceki hâlinde yer, klasör ve düğmeler tek ekrandaydı, OneDrive seçilince sunucu eklemek ve ayrıca Connect OneDrive görünüyordu, karışıktı):

| Adım | Sync Personal | Add space |
|---|---|---|
| 1. Where should it be kept? | OneDrive, Scrawl server; şimdiki yer "Now" etiketli | OneDrive, Scrawl server |
| 2. OneDrive | Bağlı değilse giriş kendiliğinden açılır, sonra klasörler | aynı; Shared'da linkle bulunan klasör de |
| 2. Scrawl server | Which server?: bağlı sunucular, Connect a server…; hiç yoksa doğrudan adres | aynı; adres ya da davet linki |
| 3. OneDrive'da son | İlk kez bağlarken yok: klasörün düğmesi Sync to "<ad>" bitirir. Taşırken klasör, notlar, eski kopyanın kutusu | Folder, Name (klasörün adı hazır), gerekirse Your name ve Your email |
| 3. Sunucuda son | Space on <adres>: New space "Personal" ya da hesabın oradaki kişisel space'i; başkasının sunucusunda "Not your server" | New space ya da davet edilip bu cihazda olmayan space'ler; Name |
| Düğme | Sync with <yer>, Move to <yer> | Add "<ad>" |

- **Geri:** ilk adımda Cancel, sonrakilerde Back. Zaten durduğu yer ya da klasör seçilince pencere kapanır, bir şey değişmez.
- **Kendi uygulama kaydı** (Use your own app registration) yalnız bir giriş olmayınca ilk adımda çıkar.
- **Not:** ilk kez bağlarken "On your other devices, choose this same folder (space): what each has is put together, and nothing is lost."; taşırken "Your other devices go on syncing with <eski yer> until each is changed to this same space."
- **Stop syncing…** yalnız bu cihaz sync'i bırakır: bulut kopyası ve diğer cihazlar bugünkü gibi devam eder. Kutu ve taşındı işareti yoktur.
- **Sunucunun "senin" olması** o sunucuda Owner olmaktır; Admin ve Member için uyarı çıkar. Rol cihazdaki sunucu kaydında zaten durur (`KnownServer.role`).

### 2.5 Connect a server…, pencerenin bir adımı

Bugün Connect a server… Add space'in üstünde ayrı bir pencere açar; kurulum, katılma ve giriş de öyle. Artık aynı pencerenin bir adımıdır: adres alanı, sunucu cevap verince ne istediği (giriş, kurulum ya da katılma) aynı adımda açılır; Sign in, Set up ya da Join'den sonra o sunucunun son adımı gelir. Sync Personal'da alan yalnız adres alır ("Server address"); davet linki paylaşılan bir space'e çağırır, kişisel space'te yeri yoktur. Telefonda bu zaten sheet'lerin içinde bir sayfadır, aynı kalır.

### 2.6 Telefon

- Settings › Spaces: Personal ve Shared bölümleri; Reorder yalnız Shared'ı sıralar.
- Kişisel space'in sayfası: 2.2'deki gibi; sync olmuyorken Sync with (OneDrive, Scrawl server), sync oluyorken Synced with (yer; altındaki durum satırı sync sayfasını açar), sonra Move to another place… ve Stop syncing…
- This device (cihazın adı) telefonda da bilgisayarda da Settings › About'tadır: yalnız iki cihazda birden değişen notun kopyasının adında kullanılır.
- Sync Personal bir sheet'tir: 2.4'teki adımlar; solda Cancel ya da Back, son adımda sağda Sync ya da Move; eski kopya için bir anahtar, kapalı. Uyarı ve notlar masaüstündekiyle aynı.
- Sync sayfasında Connect OneDrive ve Disconnect kalkar; yer kişisel space'in sayfasından seçilir.

### 2.7 Personal moved

Kişisel space başka bir cihazda taşındıysa bu cihaz eski yerle sync'i durdurur. Durum çubuğunda sarı "Personal moved", telefonda Sync satırında uyarı işaretiyle "Moved". Kişisel space'in sayfasında ve sync sayfasında açıklama: "<Cihaz> moved it to <yer> on <gün>, and syncing here stopped." ve Move this device too (telefonda Move this phone too). Düğme 2.4'teki pencereyi yeni yer ve oradaki space seçili açar; bu cihaz o hesapta değilse önce giriş adımı gelir. Not: "What is on this device and not there yet goes with it." Eski kopyanın kutusu burada yoktur; o karar taşıyan cihazındı. Taşındıktan sonra eski yere ilk kez bağlanan cihaz da aynı ekranı görür, hiçbir şey inmeden. Yanındaki Stop syncing… ile bırakıp aynı yere yeniden bağlanan cihaz orayı bilerek seçmiştir, bir daha durdurulmaz.

## 3. Veri

### 3.1 Cihazda

Kişisel space'in bağlantısı bugünkü gibi `scrawl.sync`'tedir (`Connection`): `provider` `'onedrive' | 'server'`. Sunucuda `folder.id` space'in id'si, `server` adresi. `since`: bu yere bağlanırken cihazın bildiği son taşımanın zamanı; izlerken izlenen işaretin zamanı. Cihaza söylenen ya da cihazın kendi yaptığı son taşıma `scrawl.syncMoveTold`'da durur, hiç yoksa `since` 0'dır ve yerdeki her işaret sayılır (1 Ocak 2027: önce bağlanma anıydı; taşındıktan sonra kurulan bir cihaz eski klasöre bağlanınca işareti atlayıp eski kopyayla sync oluyordu). Taşınınca yeni bağlantı eskisinin yerine yazılır, eski yerin sync durumu (`.scrawl/sync-state.json`, `.scrawl/sync-base`) silinir; yeni yerde ilk tur iki tarafı birleştirir.

### 3.2 Taşındı işareti: `.scrawl/moved/<zaman>.json`

Eski yere yazılır, her taşımada yeni bir dosya, adı taşındığı an (milisaniye). Böylece bir işaretin üstüne yazılmaz, aynı yere geri taşınınca eskisiyle yenisi karışmaz. Geri taşınan yerdeki eski işaretleri taşıyan cihaz ilk turdan sonra siler (`clearMarks`), yoksa oraya yeni bağlanan cihaz başka yere gönderilirdi. İşaretler sync'lenmez (`isSynced` dışında); motor onları turdan önce okur:

```json
{
  "to": { "provider": "server", "account": "kaan@outlook.com", "place": { "url": "https://kaan.scrawlnotes.com", "space": "sp-3k9x2m7q" } },
  "by": "Desktop PC",
  "at": 1792165695349
}
```

`to` bir `SpaceSource`'tur (OneDrive'da `place: { item, path, drive? }`). İçinde sır yoktur; okuyan yalnız aynı kişinin diğer cihazlarıdır.

### 3.3 Sunucuda

`spaces` tablosuna bir sütun, yeni bir şema sürümüyle:

```sql
ALTER TABLE spaces ADD COLUMN personal_of TEXT REFERENCES accounts (id);
CREATE UNIQUE INDEX spaces_personal ON spaces (personal_of) WHERE personal_of IS NOT NULL;
```

Kişisel space'in tek üyesi sahibidir (`members`'ta `manager`). Bir hesabın bir sunucuda en çok bir kişisel space'i olur.

## 4. Sunucu

| İstek | Değişen |
|---|---|
| `GET /server` | `personal: true`: sunucu kişisel space tutar. Bunu söylemeyen eski bir sunucu `personal`'ı tanımaz ve paylaşılan bir space açardı; uygulama onu Sync Personal'da seçtirmez, "{host} does not keep personal spaces yet. Its owner updates it first." der |
| `POST /spaces` `{ id, name, personal: true }` | herkese açık (Member dahil); hesabın orada kişisel space'i varsa 409 `personal-exists`. `personal` yoksa bugünkü gibi yalnız Owner ve Admin |
| `GET /spaces` | her satırda `personal: boolean` |
| `POST /spaces/:id/invites` | kişisel space'te 403 `personal` |
| `PATCH` ve `DELETE /spaces/:id/members/:account` | kişisel space'te 403 `personal` |
| `GET /accounts` | "kaç space'te" sayısına kişisel space girmez |
| `DELETE /accounts/:id` | hesap paylaşılan space'lerden çıkar, kişisel space'indeki üyeliği kalır. Anahtarları geri alındığı için kimse açamaz; kişi aynı e-postayla davetle döndüğünde (`joining`, var olan satırı açar) kişisel space'ine yeniden ulaşır |

- **Görünürlük:** bir hesap yalnız üyesi olduğu space'leri görür (`spaces.of`); kişisel space'in tek üyesi sahibi olduğu için Owner ve Admin onu görmez, açamaz, içinden kimseyi çıkaramaz. Yeni bir yetki kuralı gerekmez; yukarıdaki retler yalnız sahibin kendi kişisel space'ine birini çağırmasını engeller.
- **Diskte, yedekte, dışa aktarmada:** sunucunun sahibi makineye ulaşır; kişisel space yedeğe ve `scrawl-server export`'a girer. Pencere bunu "Not your server" uyarısıyla söyler.
- **Ajan (`/mcp`):** `spaces` aracı kişisel space'i `personal: true` ile listeler. `save_task`'te `list` verilmezse görev hesabın o sunucudaki kişisel space'inin Inbox'ına gider; kişisel space o sunucuda değilse `list` bugünkü gibi zorunludur. `design/agent.md` 7.2 ve 7.3 bu dilimde buna göre düzeltilir.

## 5. İstemci

- **core, sunucu:** `ServerAccount.openSpace(id, name, { personal })`; `ServerSpace`'e `personal`.
- **core, motor:** yeni hata `RemoteMoved` (işaretin içeriğiyle) ve `SyncOptions.movedSince`. Motor değişiklik listesini aldıktan sonra, hiçbir şey uygulamadan önce bakar: listede `movedSince`'ten sonra bırakılmış bir işaret varsa en yenisini okur ve `RemoteMoved` atar. Daha eskisi, cihazın izlediği ya da bilerek geçtiği bir taşımanındır ve atlanır. `movedSince` yalnız kişisel space'e verilir; paylaşılan space işarete bakmaz. Eski kopyayı silmek `clearLeftPlace`'tir (core, `moved.ts`). Uygulamadan önce durmak şart: taşıyan cihaz eski kopyayı silmişse, işareti görmeden uygulanan bir tur bu cihazdaki notları da silerdi.
- **Sync servisi** (`apps/web/src/sync.ts`):
  - `connect(connection)` OneDrive'ın yanında sunucuyu da kurar.
  - `move(to, deleteLeft)`: (0) eski yerle bir tur daha yapar ve o turun büyüklüğü yüzünden orada bıraktığı dosyaları indirir; böylece hiçbir şey yalnız eski yerde kalmaz. Tur geçmezse ya da bir dosya inmezse hiçbir şey taşınmaz, pencere nedenini söyler; bu sırada pencerede "Syncing with OneDrive first…" ve "Downloading 2 large files from OneDrive… 12 MB of 40 MB" yazar. (1) eski yere işareti yazar; (2) bağlantıyı değiştirir (`since` işaretin zamanı), eski durumu siler, yeni yerde ilk turu başlatır; (3) kutu işaretliyse ilk tur durmadan bitince eski yerde kökteki her şeyi siler, `.scrawl/moved/` kalır. Silme turdan önce yapılmaz, böylece bir şey yolda kaybolmaz. Silinecek yer cihazda `scrawl.syncClear`'da durur; silme yarıda kalırsa bir sonraki turdan sonra sürer.
  - Yeni durum `SyncPhase` `'moved'`; `SpaceSync`'e `moved: { to, by, at }`. Bu durumda tur çalışmaz. Durum çubuğu "Personal moved", telefonun Sync satırı "Moved" der. İzlemek `connect` ya da `connectServer`'dır, `since` izlenen işaretin zamanı: yeni yerde ondan sonra bırakılmış bir işaret varsa cihaz onu da izler.
  - Not synced: bugünkü `disconnect()`.
- **Pencere:** Sync Personal'ın kendi hook'u var (`useSyncPersonal`), masaüstündeki `SyncPersonalDialog` ve telefondaki sheet onu kullanır; Add space `useAddSpace`'te kalır. `ServerConnect.tsx`'teki ayrı pencere ve sheet bir adım bileşenine döner (`ConnectStep`), pencerenin içinde çizilir.
- **Ekranlar:** `Settings.tsx` (iki bölüm, `PersonalPage`'in Sync bölümü, `SpacePage`'in etiketi), `SyncViews.tsx` (Sync satırının halleri, durum çubuğu), `PhoneSpaces.tsx`, `PhoneSync.tsx`; metinler `packages/i18n/src/en.ts`.

## 6. Güvenlik

- Kişisel space'e yalnız sahibinin cihaz anahtarı ve ajanı ulaşır; davet ve üye işlemleri sunucuda reddedilir, istemcinin göstermemesine güvenilmez.
- Sunucunun sahibi diskteki her şeye ulaşabilir; bu bir yetki açığı değil, kendi kurduğu makinenin gerçeğidir ve pencere söyler. Uçtan uca şifreleme bu işte yoktur.
- İşareti okuyan cihaz yalnız kendi hesabıyla ulaşabildiği yere gider; işaretteki adres giriş istemeden hiçbir şey açmaz.

## 7. Testler

- **Sunucu:** Member'ın kişisel space açması; ikincisinin reddi; kişisel space'te davet ve üye işlemlerinin reddi; başkasının `GET /spaces`'inde görünmemesi; hesap sayısına girmemesi; hesap çıkarılınca kişisel üyeliğin kalması, davetle dönünce ulaşılması; ajanın listesiz görevi kişisel Inbox'a koyması.
- **Motor:** listede işaret varken hiçbir şeyin uygulanmaması (aynı listede silmeler de olsa yerel dosyalar yerinde); tam listede işaret; işaretin silinmiş olarak gelmesinin durdurmaması.
- **Sync servisi:** taşımada sıra (önce işaret, sonra yeni yer, en son eski kopyanın silinmesi); ilk tur durursa eski kopyanın silinmemesi; Not synced'in uzak tarafa dokunmaması; Move this device too'nun işaretteki yeri seçmesi.
- **Elle:** web'de ve telefon boyutunda her ekran; iki cihazla OneDrive'dan sunucuya taşıma ve diğer cihazın izlemesi; masaüstü uygulamasında aynısı; iPhone.

## 8. Dilimler

1. **Ayrım:** Settings › Spaces'te iki bölüm, kişisel ve paylaşılan space'in sayfaları, telefonda aynısı. Davranış değişmez.
2. **Tek pencere:** iki kipli hook, Sync Personal (Not synced, OneDrive), Connect a server… pencerenin bir adımı (iki kipte de), sync servisinde sunucuyu da kuran `connect`.
3. **Sunucuda kişisel space:** şema, API ve retler, ajanın varsayılan listesi, istemcide sunucu seçeneği ve "Not your server"; sunucunun yeni sürümü.
4. **Taşıma:** işaret, motorun durması, `move`, eski kopyanın silinmesi, Personal moved ve Move this device too.

Her dilim bitince commit sorulur; 3. dilim sunucunun yeni sürümünü ister, onun yayını ayrıca sorulur.

## 9. Kararlar (16 Ekim 2026)

1. Kişisel space tektir ve cihazda, OneDrive'da ya da bir Scrawl sunucusunda durabilir.
2. Kişisel ve paylaşılan space'ler Settings › Spaces'te ve space'in sayfasında keskin ayrılır: Personal ve Shared; kişiselde People yok, yer değiştirme var; paylaşılanda People var, yer değiştirme yok.
3. Not synced ve yer değiştirme yalnız kişisel space'tedir; paylaşılan space sync'siz açılmaz.
4. Yer değişince eski kopya pencerede bir kutuyla sorulur, kutu kapalı gelir. Eski yerde her durumda taşındı işareti kalır; kutu işaretliyse yalnız o kalır. Diğer cihazlar işareti görünce durur, Move this device too ile izler.
5. Not synced seçilince yalnız o cihaz durur; bulut kopyası ve diğer cihazlar devam eder.
6. Sunucudaki kişisel space'i yalnız sahibi görür; Owner ve Admin göremez, açamaz. Başkasının sunucusu seçilince pencere sahibinin oradakilere ulaşabileceğini söyler.
7. Sunucuda hesabı olan herkes, Member da, orada bir kişisel space açabilir.
8. Sunucudan çıkarılan hesabın kişisel space'i kalır; kimse açamaz, kişi geri gelince ona yeniden ulaşır.
9. Sunucudaki ajan listesi verilmeyen görevi kişisel space'in Inbox'ına koyar; kişisel space o sunucuda değilse liste zorunlu kalır.
10. Ekranda Personal ve Shared adları, "Only you" ve "Shared" etiketleri; pencerenin adı Sync Personal, şimdiki yer "Now" etiketli; Connect a server… pencerenin bir adımı ve giriş de o adımda; kişisel space'te davet linki yok; taşıma diğer cihazları kendiliğinden geçirmez; telefonda Location satırı.

## 10. Space silme (3 Aralık 2026)

Kaan bir space'i silmek istedi; yalnız Remove from this device vardı ve o yalnız bu cihazdan kaldırıyor. Kararlar 3 Aralık'ta onaylandı (10.6). Taslak `design/mockups.html` › Space silme: **Space'in sayfası**, **Delete: ad yazılmadan**, **Delete: ad yazılınca**, **OneDrive'da**, **Telefon**; 3 Aralık'ta onaylandı, onayla gelen dört ek 10.7'de.

### 10.1 Kim, neyi

- **Sunucudaki space'i** space'in Manager'ları siler. Sunucunun Owner'ı ve Admin'leri de o space'teyse siler; bugün de Manager sayılıyorlar (`Spaces.manages`). Space'te olmayan Owner silemez, space'i görmüyor.
- **OneDrive'daki space'i** yalnız klasörün sahibi siler: bağlantısında `drive` olmayan, klasör kendi OneDrive'ında olan. Klasör OneDrive'ın çöp kutusuna gider, oradan geri alınır. Başkasının klasöründen (Shared, linkle) eklenen space'te Delete space yoktur.
- **Personal silinmez.**

### 10.2 Ne gider

- **Sunucuda** herkes için, geri gelmez: dosyalar ve klasörler, geçmişleri (`versions`), space'in çöpü (o da space'in dosyası), room'lar (`general` dahil) mesajları, ekleri, tepkileri, mention'ları ve aramadaki kelimeleriyle, davetler ve davet linki, üyelikler. Bir dosya diskten de silinir, sunucuda onu başka bir şey kullanmıyorsa. DM'ler kalır. Sunucunun aldığı yedeklerde space, yedek silinene kadar durur.
- **OneDrive'da** klasör, içindekilerle birlikte çöp kutusuna.
- **Silen kişinin bu cihazında** space listeden kalkar, kopyası da silinir: Remove from this device'ın kutusu işaretliymiş gibi, önce sync durur.
- **Diğer üyelerin cihazlarında** ve silen kişinin öbür cihazlarında kopya kalır. Bugünkü yazı çıkar: sunucuda "This space is no longer on …, or you were taken out of it. Its copy stays on this device.", OneDrive'da "The folder of this space is gone from OneDrive, or is no longer open to you. …". Remove from this device ile kaldırırlar; telefonda space'in Sync sayfasında Sync now yerine Remove durur, yazının sonunda "Remove it to take it off this phone." (4 Aralık). Hesabın ayarlarıyla taşınan space listesi (yukarıdaki 19 Ekim kuralı) her cihazın kendi listesidir; space, kişi onu her cihazından kaldırınca o listeden de düşer.

### 10.3 Ekranlar

- **Bilgisayarda** paylaşılan space'in sayfasında (2.3), Remove from this device'ın altında kırmızı çerçeveli **Delete space…** ve yanında "For everyone in it, for good." Yalnız silebilene görünür. Kenar çubuğunun ··· menüsünde ve Settings › Spaces satırının menüsünde yoktur.
- **Pencere:** başlık `Delete “Game Development”?`. Altında ne gittiği:
  - sunucuda: "Everything in it goes for everyone in it, for good: its notes, tasks, boards, collections and files with their history and trash, and its rooms with their messages. Direct messages stay. The copy on this device is deleted too."
  - OneDrive'da: "Its folder goes to the recycle bin of your OneDrive with everything in it, and can be brought back from there. It is gone for everyone who works in it, and the copy on this device is deleted."
  - Sonra "Type **Game Development** to delete it." ve bir alan. Kırmızı **Delete space** yazılan ad space'in adıyla aynı olunca çalışır (baştaki ve sondaki boşluk sayılmaz, büyük-küçük harf sayılır). Cancel ve Esc kapatır. Silinemezse neden pencerede yazar ("Could not delete Game Development: …"), pencere açık kalır.
  - Silinince pencere kapanır, Settings › Spaces listesine döner; space listede ve kenar çubuğunda yoktur. Açık sekmeleri kapanır, Remove from this device'taki gibi.
- **Telefonda** space sayfasının ··· menüsünde, Remove from this phone'un altında kırmızı **Delete space**. Bir sheet açılır, klavyenin üstünde: Cancel, başlık Delete space, sağda kırmızı Delete (ad yazılana kadar soluk). Altında ne gittiği (telefondaki kopya için "this phone"), sonra adı yazılan alan; yazı 16 px.

### 10.4 Teknik

- **Sunucu:** `DELETE /api/v1/spaces/:id` → 204. `Chats.deleteSpace(by, space)`: space yoksa 404 `no-space`, kişi içinde değilse 403 `not-member` (bugün başka space isteklerinin verdiği), kişisel space 403 `personal`, Manager değilse 403 `not-allowed`. Önce üyeler alınır. Tek transaction'da: space'in room'ları `Chats.deleteRoom`'la aynı `dropRoom` ile (`messages_fts`, `message_files`, `mentions`, `reactions`, `messages`, `chat_members`, room dosyalarının `chat_uploads`'u, `chats`), sonra `Spaces.drop`: `entries`, `versions`, `invites`, `members`, `spaces`. Sonra kullanılmayan hash'ler diskten (`Blobs.remove`): room silmedeki "başka bir yerde kullanılıyor mu" denetimi ortak `unused` yardımcısında, ikisi de onu kullanır. Bitince her üyeye `live.nudge(account, space)`: cihazları sync eder, `no-space` alır ve 10.2'deki yazıyı gösterir; `chats.leftSpaces` gibi bir `chat` olayı space'in room'larını Chat listesinden düşürür. Ajanın `spaces` listesi üyelikten geldiği için space oradan da düşer; space'e bakan bir uyandırma aboneliği bir şey bulamaz.
- **Core:** `ServerAccount.deleteSpace(space)`. `OneDriveAccount.deleteFolder(id)`: `DELETE /me/drive/items/{id}` (OneDrive çöp kutusuna atar; 404 zaten silinmiş sayılır).
- **Web:** `useSpaceManage(space)` (eski `useSpaceRename`) `canDelete` ve `deleteThere` da verir: sunucuda Rename'i gösteren aynı yetki, OneDrive'da bağlantıda `drive` yok. `DeleteSpaceDialog` (Settings.tsx, `RemoveSpaceDialog`'un yanında) ve telefonda `DeleteSpaceSheet` (PhoneSpaces.tsx); `PhoneSpaceMenu`'ye bir satır. Silme başarılı olunca `session.removeSpace(id, true)`.
- **Metinler:** `settings.deleteSpace`, `settings.deleteSpaceNote`, `settings.deleteTitle`, `settings.deleteOnServer`, `settings.deleteOnOneDrive`, `settings.deleteType`, `settings.deleteAction`, `settings.notDeleted`, `phone.deleteOnServer`, `phone.deleteOnOneDrive`, `phone.deleteType`, `phone.deleteAction`.
- **Belgeler:** PLAN 4.x Ayarlar (Spaces) ve 8. aşama satırı, `design/server.md` 5.2, Help'in spaces sayfası.
- **Yayın:** sunucu (yeni sürüm) ve web; masaüstü sonraki sürümle.

### 10.5 Testler

- **Sunucu:** Member silemez (403); kişisel space silinmez; Manager siler: space herkesin `GET /spaces`'inden gider, `changes` isteği `no-space` döner; room'lar, mesajlar ve arama gider; davet linki çalışmaz; yalnız o space'te kullanılan dosya diskten silinir, başka bir space'te ya da DM'de kullanılan kalır; space'te olmayan Owner silemez (`not-member`); aynı id'yle yeniden açılabilir.
- **Core:** sahte Graph'ta klasör silinince öbür kasa `RemoteFolderGone` alır.
- **E2E:** bilgisayarda Manager Delete space…'i görür, Member görmez; ad yazılmadan düğme çalışmaz; silinince space kenar çubuğundan ve Settings'ten gider; ikinci kişinin cihazında "no longer on" yazısı çıkar. Telefonda ··· › Delete space › sheet › ad › space gider.

### 10.6 Kararlar (3 Aralık 2026, onaylı)

1. Sunucudaki space'i space'in Manager'ları siler; sunucunun Owner'ı ve Admin'leri de o space'teyse.
2. OneDrive'daki space'i yalnız klasörün sahibi siler; klasör OneDrive'ın çöp kutusuna gider. Başkasının klasöründen eklenen space'te yalnız Remove from this device kalır.
3. Personal silinmez.
4. Sunucuda her şey herkes için, geri alınamaz biçimde gider; DM'ler kalır. Sunucuda geri alma beklemesi yok.
5. Silen kişinin cihazında space listeden kalkar, kopyası da silinir.
6. Diğer üyelerin cihazlarında kopya kalır, bugünkü "no longer on …" yazısı çıkar, Remove from this device ile kaldırırlar; silen kişinin öbür cihazları da böyle. Sunucu silinen space'i hatırlamaz.
7. Bilgisayarda Delete space… space'in sayfasında, Remove from this device'ın altında, kırmızı; yalnız silebilene görünür; kenar çubuğu menüsünde yok.
8. Pencere neyin gideceğini söyler; space'in adı yazılmadan Delete space çalışmaz.
9. Telefonda space sayfasında (··· menüsü) Remove'un altında kırmızı Delete space; sheet'te ad yazılır.

### 10.7 Taslağın onayıyla gelenler (3 Aralık 2026)

1. Settings › Spaces satırının ··· menüsünde Delete space yok; yalnız space'in sayfasında ve telefonda sayfanın ··· menüsünde.
2. Yazılan ad büyük-küçük harfe duyarlı; baştaki ve sondaki boşluk sayılmaz.
3. Silinemezse neden pencerede (telefonda sheet'te) yazar, pencere açık kalır.
4. Silinince Settings, Spaces listesine döner; space'in açık sekmeleri kapanır.
