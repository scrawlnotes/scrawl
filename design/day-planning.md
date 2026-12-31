# Gün planlama: saat, süre, doluluk, tekrar ve Today'in özeti

Durum: 4 Aralık 2026, onaylı. Kullanıcı OpenTodo'yu (open-todo.app) inceletti, görevlerde bizden iyi yaptığı şeylerden beşini seçti. Kararlar 13. bölümde, dışarıda kalanlar 14. bölümde; ikisi de 4 Aralık'ta onaylandı. Mockup: `design/day-planning.html`.

## 1. Kapsam

### 1.1 Bugün

- **Tarih yalnız gündür.** Görevin `due` alanı `YYYY-MM-DD`; saat ve süre yoktur. Kayıtların takvimde saati ve süresi vardır, görevlerin yoktur.
- **Takvim:** Tasks'in Week ve Day görünümünde görevler yalnız günün üst şeridinde durur. Saat kutularında yalnız kayıtlar, Outlook/Google etkinlikleri ve toplantılar vardır.
- **Tekrar yoktur.** `recurrence` alanı ayrılmış ama kullanılmaz. Kayıtların tekrarı (Gym gibi) haftanın günleridir; toplantılarınki her hafta içi ya da her hafta.
- **Yazınca yalnız gün okunur** (`Dentist fri`); `@` etiket seçer. Okunan gün başlıkta işaretli görünür ve Date çipine geçer; çipteki × okumayı geri alır, kelimeler başlıkta kalır. Telefonun hızlı eklemesi günü de okumaz.
- **Ekleme bildirimi:** Tasks'ten eklenen görev için "{name} added to {place}" çıkar; liste sayfasında çıkmaz. Yazılan gün ekrandaki günden başkaysa bunu söyleyen bir şey yoktur.
- **Son tarih bildirimi** yalnız sunucudaki space'lerde, her sabah 09:00'da gider. Remind, verilen kişiyi o an dürter; saati yoktur.

### 1.2 Ne değişir

1. **Saat ve süre:** göreve saat ve süre verilir. Saatli görev takvimde saatinde, süresi kadar durur.
2. **Doluluk:** her günün yanında o günün ne kadar dolu olduğu yazar (`4h 15m / 8h`).
3. **Tekrar eden görevler:** "every weekday", "every 2nd tue" gibi kurallar.
4. **Yazınca anlama:** gün yanında saat, süre, tekrar, `p1` ve `#liste` de okunur.
5. **Ekleme bildirimi:** görev ekranda görünmeyen bir yere gidince nereye gittiğini söyler; Show oraya götürür.
6. **Today'in özeti:** Tasks'in en üstünde günü anlatan tek cümle.

### 1.3 Ne yapmaz

Kullanıcının 4 Aralık'ta çıkardıkları: ayrı son tarih (deadline), sırayla dönen işler, gün yerine dönem (bu hafta, bu ay), Close the day, Process the Inbox, Weekly review, Ctrl+K'ya işlemler, telefonda Today kartları, uygulama simgesinde görev sayısı, görevden göreve ↑/↓, herkese açık liste linki.

Benim önerimle dışarıda kalanlar (onaylı): 14. bölüm.

### 1.4 Başka ürünlerde

- **Todoist:** saat ve süre (Duration); "every weekday" gibi yazılan tekrar; yazılan kelimeler işaretlenir, tarih çipine geçer.
- **OpenTodo:** günün doluluğu (`4h 15m / 8h +2?`), Today'in özet cümlesi, takvimde sürükleyerek saat verme.
- **Sunsama, Akiflow:** takvimle birlikte günlük plan; iş saatine göre doluluk.

## 2. Saat ve süre

### 2.1 Ne tutulur

- **Saat:** dosyada `10:00` gibi, 24 saat. Bilgisayarda öyle yazılır; telefonda bütün ekranlarda (Chat, Calendar, görevler) telefonun kendi 12/24 saat ayarına uyar. Yalnız tarihli görevde olur; tarih kalkınca saat de kalkar.
- **Süre:** 5 dakika ile 12 saat arası. Saatten bağımsızdır: saati olmayan görevin de süresi olabilir ("45 dk sürer, gün içinde bir ara").
- **Saat dilimi:** saat, görevi kim nerede açarsa onun saatidir. İstanbul'da 10:00 yazılan görev Londra'da da 10:00 görünür, Todoist'teki gibi. Takvim etkinlikleri ve toplantılar kendi saat dilimleriyle gelir.

### 2.2 Nasıl verilir

- **Tarih seçicide** (masaüstünde DatePop, telefonda DateSheet) en altta iki düğme: Time ve Repeat, Todoist'teki gibi. Güne tıklamak bugünkü gibi seçer ve kapatır.
  - **Time** seçicinin içinde açılır: saat (yazılır ya da 15 dakikalık listeden seçilir) ve süre (None, 15m, 30m, 45m, 1h, 1h 30m, 2h, 3h ya da yazarak); altta Cancel ve Save. Gün seçilmemişse Save bugüne koyar.
  - **Repeat:** 4.2.
  - Telefonda Time ve Repeat, günlerin altında değeri sağda yazan iki satırdır; dokununca kendi sheet'i açılır.
- **Yazarak:** 5. bölüm.
- **Takvimde:** Day ve Week'te görevi saat kutusuna sürüklemek saatini verir. Alt kenarını çekmek süresini verir, kayıtlardaki gibi. Üst şeride sürüklemek saati kaldırır, süre kalır.

### 2.3 Satırda

- **Tasks'in listesinde:** saat, başlığın önünde soluk yazıyla (`10:00`). Süre sağda (`45m`). Saati geçmiş görevin saati kırmızıdır.
- **Liste sayfasında:** tarih çipi `Fri 10:00`, yanında süre `45m`.
- **Telefonda:** satırın altındaki tarih satırında `10:00 · 45m`.
- **Tekrar eden görevde** tarihin yanında ⟳ işareti; üstüne gelince kural yazar ("Every weekday").

### 2.4 Gün içinde sıra

- Önce saatli görevler ve etkinlikler, saat sırasıyla; sonra saatsiz görevler, bugünkü sıralarıyla (öncelik, sonra listedeki sıra).
- Tasks'teki kayıtlar da bu kurala uyar: saatliler önce. Koleksiyonun kendi takviminde bugün saatsizler önce geliyor; o değişmez.

### 2.5 Saati geçince

Görev Today'de kalır, saati kırmızı olur. Gün bitince Overdue'ya geçer, bugünkü gibi.

### 2.6 Bildirim

- **Sunucudaki space'te** saatli görev, saatinde ayrıca bildirir: `10:00 · Sprint planning`. Bildirim görevin verildiği kişiye gider; verilmemişse görevi açana.
- **09:00 bildirimi kalır:** saatsiz görevleri bugünkü gibi söyler, saatlileri saatleriyle listeler.
- **Kişisel space'te** (OneDrive) bugün de son tarih bildirimi yok; bu iş onu değiştirmez.

### 2.7 Outlook ve Google

- Saatli görev takvime saatli etkinlik olarak gider; süresizse 30 dakikalık. Saatsiz görev bugünkü gibi tüm gün etkinliğidir.
- Takvimde saati ya da süresi değiştirilirse Scrawl'a geri gelir. Bugün yalnız gün geri geliyor.

## 3. Doluluk

### 3.1 Ne sayılır

- **Görevler:** o günün Mine görevlerinin süreleri, açık olanlar ve o gün bitenler. İş bitirdikçe sayı düşmez; sayı günün planıdır.
- **Takvim:** o günün saatli Outlook/Google etkinlikleri ve Scrawl toplantıları, süreleriyle. Tüm gün etkinlikleri sayılmaz.
- **Süresiz görev** 0 sayılır; sayının yanında kaçının süresi olmadığı yazar (onaylı, 4 Aralık).
- **Sayılmayanlar:** gecikmiş görevler (bugüne değil Overdue'ya aittir), kartlar ve kayıtlar (süreleri yok; süresiz sayısına da girmezler).
- Aynı saatteki görev ve toplantı ikisi de sayılır: basit toplam.

### 3.2 Günün uzunluğu

- **Workday:** Settings › Calendars'ta; varsayılan 8 saat, Pazartesi–Cuma.
- **İş günü olmayan gün** (hafta sonu) yalnız toplamı gösterir: `2h 30m`, sınır ve kırmızı yok.
- Ayar kişinindir, her cihazda aynıdır (9. bölüm).

### 3.3 Nerede görünür

- **Tasks › List:** her günün başlığının sağında `4h 15m / 8h` ve ince bir çubuk. Aşınca kırmızı: `9h 30m / 8h`. Süresiz görev varsa soluk yazıyla `· 2 with no duration`.
- **Tasks › Calendar:** Week ve Day'de gün başlığında aynısı. Month'ta yer olmadığı için yok.
- **Telefon:** gün başlığının altında ikinci satır: çubuk ve `4h 15m / 8h · 2 with no duration`. Day görünümünde başlıkta.
- **Ne zaman:** günün en az bir süreli görevi ya da saatli etkinliği varsa. Hiç yoksa gün başlığı bugünkü gibidir.
- **Yalnız Mine'da.** Başka kapsamda ve süzülmüş hâlde görünmez: başkasının takvimini bilmiyoruz.

## 4. Tekrar eden görevler

### 4.1 Kurallar

| Yazılan | Anlamı |
|---|---|
| `every day`, `daily` | Her gün |
| `every weekday` | Pazartesi–Cuma |
| `every week`, `weekly` | Her hafta, görevin gününde |
| `every mon`, `every mon, thu` | Her hafta o günlerde |
| `every 2 weeks`, `every other week` | İki haftada bir |
| `every month`, `monthly` | Her ay, görevin tarihinde |
| `every 15th`, `every last day` | Her ayın 15'i, ayın son günü |
| `every 2nd tue`, `every last fri` | Her ayın ikinci Salısı, son Cuması |
| `every year`, `yearly` | Her yıl, aynı gün |
| `every 3 days after done` | Bittiği günden 3 gün sonra |

Bitişi yoktur ("until", "10 kez"); 14. bölüm.

### 4.2 Nasıl verilir

- **Tarih seçicide** Repeat düğmesi. Seçenekler görevin gününden üretilir: Every day, Every weekday, Every week on Fri, Every month on the 4th, Every year on Dec 4, Custom… (kural yazılır); tekrar varsa en altta Never. Seçilen hemen geçerli olur.
- **Yazarak:** 5. bölüm.
- Tekrarın bir günü olmalıdır. Tarihsiz göreve tekrar verilince ilk günü kuralın bugünden sonraki ilk günüdür (bugün uyuyorsa bugün).

### 4.3 Bitince

- Aynı görev, kuralın bugünden sonraki ilk gününe geçer. Saati, süresi, etiketleri ve verildiği kişi kalır; alt görevleri yeniden açılır.
- **Kaçanlar birikmez:** üç gün gecikmiş "every day" görevi bitirilince yarına geçer.
- **"after done"da** sonraki gün bitirildiği günden sayılır.
- **Toast:** `Done · next Fri 11 Dec` ve Undo. Undo görevi eski gününe, alt görevlerini eski hâline döndürür.
- **Kayıt:** timeline'a done yazılır. Bugün bitenler arasında o günün satırı olarak bir kez görünür.

### 4.4 Ertelemek, kaldırmak

- Günü elle değiştirmek (seçici, sürükleme, Reschedule) kuralı bozmaz; seri yeni günden devam eder.
- Kuralı kaldırmak: Repeat › Never.
- Silmek bütün seriyi çöpe gönderir, bugünkü silme gibi.

### 4.5 Görünüş

- **List'te** yalnız sıradaki gün, tek satır.
- **Week ve Month'ta** ilerideki günler soluk görünür. Yalnız bakmak içindir: tıklayınca görev açılır, sürüklenmez.
- **Outlook/Google'a** yalnız sıradaki gün gider; görev bitince yenisine geçer.
- **Bildirim** sıradaki günde gelir.

## 5. Yazınca anlama

### 5.1 Okunanlar

| Yazılan | Okunan | Gittiği çip |
|---|---|---|
| `fri`, `dec 12`, `tomorrow` | Gün (bugünkü gibi) | Date |
| `10am`, `10:30`, `at 3pm`, `14:00` | Saat | Date: `Fri 10:00` |
| `for 45m`, `45 min`, `1h`, `1h30`, `for 2 hours` | Süre | Date: `Fri 10:00 · 45m` |
| `every mon`, `daily`, `every weekday` | Tekrar | Date: ⟳ ile |
| `p1`, `p2`, `p3` | Öncelik | Priority |
| `#Roadmap` | Görev listesi | Yer çipi |
| `@hata` | Etiket (bugünkü) | Labels |
| `yarın`, `cumaya`, `haftaya cuma`, `3 gün sonra`, `12 Aralık'ta` | Gün, Türkçe | Date |
| `saat 3'te`, `saat 15.00`, `saat üçte`, `akşam 7'de`, `3 buçukta` | Saat, Türkçe | Date |
| `2 saat`, `45 dk`, `yarım saat`, `bir buçuk saat` | Süre, Türkçe | Date |
| `her gün`, `her pazartesi ve perşembe`, `hafta içi her gün`, `her ayın 1'i`, `3 günde bir` | Tekrar, Türkçe (İngilizce kuralı olarak saklanır) | Date: ⟳ ile |

### 5.2 Görünüş

- **Yeni bir çip satırı yok.** Okunan kelimeler başlıkta işaretli görünür (bugünkü gün gibi), her biri kendi çipine geçer. Eklenince başlıktan çıkar.
- **Geri almak:** çipteki × o okumayı geri alır; kelimeler başlıkta kalır ve bir daha okunmaz. Date çipindeki × gün, saat, süre ve tekrarı birlikte kaldırır. Tek birini kaldırmak için seçici açılır (Time › None).
- **Saat tek başına** yazılırsa gün bugündür; saat geçmişse yarın. Bugün "Nov 16" geçmişse gelecek yılın 16 Kasım'ı oluyor; aynı kural.
- **Sayı tek başına saat değildir:** `10` okunmaz. `10am`, `10:00` ya da `at 10` gerekir.
- **`p4`** okunmaz; öncelik yok demektir.
- **`#` liste seçicisi:** `#` yazınca `@`'daki gibi seçici açılır: bütün space'lerin görev listeleri, yazılana göre süzülür. Seçilen liste başlıktan çıkar, yer çipine geçer. Boşluklu adlar seçiciden seçilir.
- **Dil:** İngilizce ve Türkçe (10 Aralık); arayüz İngilizce kalır. Türkçe, görev adı çoğu zaman klavyenin mikrofonuyla söylendiği için: dikte kelimeleri düz yazar, İngilizce okuma hiçbirini tanımıyordu. Türkçede saat `saat` ya da ekiyle (`3'te`) okunur; tek başına `15.00` okunmaz, fiyat da olabilir. Süre kelimesiyle okunur (`2 saat`, `45 dk`). `sabah`, `öğleden sonra`, `akşam`, `gece` am ve pm gibidir; denmezse 1–6 öğleden sonradır (`saat 3'te` 15:00, `sabah 3'te` 03:00), 7–12 yazıldığı gibi; İngilizcede `at 3` değişmedi. `Pazar analizi` Pazar gününe düşer; kelime işaretli görünür, × geri alır.

### 5.3 Telefonda

Hızlı ekleme aynı şeyleri okur; bugün günü bile okumuyor. Okunanlar çiplerinde görünür, × aynıdır. `#` ve `@` seçicileri klavyenin üstünde açılır.

### 5.4 Ajan

MCP'nin `save_task`'ı bunları kendi alanlarıyla alır. Ajanın yazdığı başlık okunmaz, olduğu gibi kalır.

## 6. Ekleme bildirimi

- **Ne zaman:** görev, yazıldığı yerde görünmüyorsa.
  - `#` ile başka bir listeye ya da space'e gitti.
  - Tasks'te ekrandaki günden başka bir güne gitti.
  - Süzme gizliyor.
  - Kapalı bir bölüme girdi.
- **Ne der:** `Dentist added to Fri 11 Dec`, `added to Roadmap`, `added to Klinitra › Yapılacaklar`. Sağda Show; Show oraya gider ve satırı bir an vurgular.
- **Süzme gizliyorsa** bugünkü metin kalır ("Added to Inbox. The filter hides it."), yanına Show gelir; Show süzmeyi kapatmadan görevin listesini açar.
- **Tasks'te** bugün her eklemede "{name} added to {place}" çıkıyor; bu kalır, gün başkaysa günü de söyler.
- Bilgisayar ve telefon aynı metni kullanır.

## 7. Today'in özeti

### 7.1 Nerede

- Tasks'in başlığının altında, listenin üstünde. List'te ve Calendar'da.
- Yalnız açılıştaki hâlde: Mine, süzme ve arama yok.
- Telefonda kapsamın (`Mine ⌄`) altında.

### 7.2 Ne söyler

7 Aralık'ta baştan yazıldı: ilk hâli ("5h 30m of 8h", "Next is … on Thu") saatsiz ve önceliksiz çalışan biri için bir şey anlatmıyordu. Ana parça gün, liste, toplantı ve geciken; P1, saat ve süre varsa çıkan ek parçadır.

Olanlar bu sırayla:

1. **Gün, kalın:** kaç görev, kaçı bitti, kaç toplantı (Outlook, Google, Scrawl toplantıları). Toplantılar geçtikçe `2 meetings left`.
   - `14 tasks and 4 meetings today` · `14 tasks today, 6 done; 2 meetings left`
2. **Nerede ya da ne:** 5 ve daha az açık görev varsa adlarıyla, saati olanın saati ve P1'i yanında: `3 tasks today: Kira öde, Bankayı ara at 11:00 and Teklif gönder (P1).`; bir kısmı bittiyse `Left: …`. Daha fazlaysa çoğunun durduğu listeler, en çok olandan; üç ad, kalanı `2 more lists`. Hepsi tek listedeyse `all in İşler`; bir kısmı bittiyse `The rest are in …`. Aynı adlı başka liste, pano ya da koleksiyon varsa yanına space: `Yapılacaklar · Scrawl`.
3. **Süre:** görevlerin süresi günü aşıyorsa `9h 30m planned, more than your 8h day.` Aşmıyorsa hiçbir şey.
4. **Sıradaki:** bugünün sıradaki saatli görevi ya da toplantısı, adı ve saati: `Next is Standup at 10:00.` Görev zaten adıyla yazıldıysa tekrar söylenmez. Toplantılar bittiyse `No more meetings today.`
5. **Tüm gün:** `All day: Ramazan Bayramı.` İki ad, kalanı sayı.
6. **P1:** görevler adıyla yazılmadıysa; bir ya da iki tanesi adıyla (`Fix login is P1.`), daha fazlası sayıyla (`3 tasks are P1.`).
7. **Geciken ve mention:** tek geciken adıyla ve gün sayısıyla (`Renew the passport is 3 days late`), fazlası sayıyla, kırmızı; okunmamış mention tekse kim ve nerede, fazlaysa sayısı.
8. **Yarın:** bugünün işi bitince ya da bugün boşsa. `Tomorrow: 8 tasks in İşler and Qriva Yapılacaklar, 3 meetings from 9:30.` 5 ve daha az görev adıyla: `Tomorrow: Sözleşmeyi oku and Teklif gönder, 2 meetings from 9:30.` Yarın da boşsa `Nothing planned for tomorrow yet.`

Toplantının yalnız adı ve saati söylenir; davetli, link gibi ayrıntı özetin işi değil.

Örnekler:

- **Sabah:** "**14 tasks and 4 meetings today**, in İşler, Qriva Yapılacaklar and 2 more lists. Next is Standup at 10:00. 5 tasks are late, and Eren mentioned you on KLN-41."
- **Öğleden sonra:** "**14 tasks today, 6 done; 2 meetings left.** The rest are in İşler and Yapılacaklar · Scrawl. Next is Klinitra demo at 14:00. 5 tasks are late."
- **P1 ve saat kullanan biri:** "**10 tasks and 2 meetings today**, in Roadmap and Inbox. Next is Call the bank at 11:00. Fix login is P1. 2 tasks are late."
- **Hepsi bitti:** "**All 14 done for today.** Tomorrow: 8 tasks in İşler and Qriva Yapılacaklar, 3 meetings from 9:30."
- **Az görev:** "**3 tasks and 2 meetings today**: Kira öde, Bankayı ara and Qriva teklifini gönder. Next is Standup at 10:00."
- **Az görev kaldı:** "**12 tasks today, 8 done.** Left: Kira öde, Bankayı ara, MBYS raporunu yaz and Teklif gönder. No more meetings today."
- **Bayram:** "**Nothing planned for today.** All day: Ramazan Bayramı. Tomorrow: 6 tasks in İşler, 2 meetings from 9:30."

### 7.3 Tıklanınca

| Parça | Açtığı |
|---|---|
| `14 tasks` | Listede o gün |
| `4 meetings`, `2 meetings left`, süre | Calendar › Day, o gün |
| Liste adı | Listenin kendisi |
| `Standup at 10:00`, adıyla yazılan görev, P1'in adı, tek gecikenin adı, tüm gün | Görev, kart, kayıt ya da toplantı |
| `3 tasks are P1` | Listede bugün |
| `5 tasks are late` | Listede Overdue |
| `Eren mentioned you on KLN-41` | Mention'ın yeri |

### 7.4 Kural

- Cihazda, kurallarla hesaplanır; AI yok. Uygulama içi asistan olmaması kuralına uyar.
- Durum değişince hemen değişir. Mention okununca o parça düşer.
- Okunmamış: mention, atama ve yorum bildirimleri; uygulamanın simgesindeki sayının saydıkları.

## 8. Ajan ve sunucu

- **MCP `save_task`:** `time` (`"HH:MM"` ya da null), `duration` (dakika ya da `"45m"`), `repeat` (kural yazısı ya da null). `tasks` bunları döner; gün, sonra saat sırasıyla dizer. Ajan rehberi (`guide.ts`) bu alanları anlatır.
- **Ajanın tekrarlı görevi bitirmesi** uygulamadaki gibidir: `done: true` sıradaki güne geçirir; cevap yeni günü söyler.
- **Sunucu:** `due.ts` saatli görevleri saatlerinde bildirir (2.6). 09:00'daki günlük bildirim kalır.
- **Ajan kontrolü** (`check.ts`) yeni alanları doğrular.

## 9. Dosyada

Görev (`*.tasks.json`):

```json
{ "id": "…", "title": "Standup", "due": "2026-12-07", "time": "10:00", "duration": 15, "recurrence": "every weekday" }
```

- **`time`:** `"HH:MM"`; yoksa alan yazılmaz. `due` yoksa yok sayılır.
- **`duration`:** dakika, 5–720; yoksa alan yazılmaz.
- **`recurrence`:** kuralın tek biçimli İngilizce yazımı: `every weekday`, `every 2 weeks on mon`, `every month on the 2nd tue`, `every 3 days after done`. Yoksa yazılmaz.
  - Neden kelime: ekranda görünen, ajanın okuduğu ve yazdığı aynı şey; tek okuyucu. Takvime yalnız sıradaki gün gittiği için RRULE gerekmiyor.
- **`due` yalnız gün kalır.** Saati `due`nun içine koymak eski sürümlerde ve ajan kontrolünde tarihi siler (`tasks.ts:187`, `check.ts:215`). Ayrı alanlar eski sürümlerde de korunur (`...raw`).
- **`reminder`** yine kullanılmaz.
- **Workday:** kişisel space'te `.scrawl/calendars.json`'da, yalnız varsayılandan farklıysa: `"workday": { "hours": 8, "days": [1, 2, 3, 4, 5] }`.
- **Sync:** görev alanları tek tek birleşir (`merge-records.ts`). İki cihaz aynı tekrarı çevrimdışı bitirirse ikisi aynı sonraki günü yazar; timeline'da iki done kalır, zararsız.

## 10. Kodda

**Core (`packages/core/src`)**
- `tasks.ts`: `Task.time`, `Task.duration`; `addTask`, `TaskPatch`, `updateTask`; `dueTasks` gün, saat, öncelik sırasıyla; tamamlama tekrarda sıradaki güne geçirir, alt görevleri açar.
- Yeni `repeat.ts`: kuralı okur ve yazar, sıradaki günü bulur (`nextDay(rule, from)`).
- `typed-day.ts` → yazılanı okuyan genişler: saat, süre, tekrar, öncelik. `#` seçicisi web'de.
- Yeni `day-load.ts`: günün doluluğu (görevler, etkinlikler, Workday).
- Yeni `today-summary.ts`: özetin parçaları ve hedefleri; metin i18n'de.
- `calendar-sync`: görev saatliyse `start`/`end`; geri gelen saat ve süre.
- `notices.ts`: `dueWorkIn` saatleri de verir.

**Web (`apps/web/src`)**
- `TaskComposer.tsx`: işaretler ve çipler; `#` seçicisi (`useAtLabels` gibi); DatePop'a Time, Duration, Repeat.
- `Tasks.tsx`: satırda saat, süre, ⟳; tamamlama toast'ı `Done · next …`.
- `Upcoming.tsx`: gün başlığında doluluk; gün içi sıra; Week ve Day'de saat kutusunda görevler, sürükleme ve uzatma (kayıtların `movedValues`/`stretchedValues`'ı gibi); ilerideki tekrarlar soluk; özet satırı.
- `PhoneUpcoming.tsx`, `PhoneTasks.tsx`: DateSheet'e Time, Duration, Repeat; hızlı eklemede okuma; gün başlığında doluluk; özet.
- `App.tsx`: ekleme bildirimi (`addFromTasks`, `actions.add`), Show.
- `calendarWork.ts`, `calendarBack.ts`: saatli görev.
- Settings › Calendars: Workday.
- Help: `help/task-lists.md` ve Tasks'in yardımı.

**Ajan (`packages/agent/src`)**: `server.ts` (`taskFields`), `tasks.ts`, `guide.ts`, `check.ts`.

**Sunucu (`apps/server/src`)**: `due.ts`.

**Metin**: `packages/i18n/src/en.ts`.

## 11. Testler

**Birim**
- Yazılanı okuma: saat biçimleri, süre, tekrar, `p1`, `#`; yanlış okumamalar (`Call Fri Motors`, `Room 10`, `p4`, `5 days` başlıkta).
- Sıradaki gün: ay sonu, 31'i olmayan ay, 29 Şubat, ikinci Salı, ayın son günü, "after done", gecikmiş tekrar.
- Doluluk: süresiz sayısı, tüm gün etkinliği, iş günü olmayan gün, aşan gün.
- Özet: boş gün, hepsi bitti, aşan gün, mention, sıradaki.
- Sync: aynı tekrarı iki cihazda bitirmek.
- MCP: `time`, `duration`, `repeat` alanları ve kontrolü.

**E2E**
- `Standup every weekday 10am for 15m #Roadmap p2` yazmak: işaretler, çipler, ×, eklenen görev ve bildirimi.
- Tekrarlı görevi bitirmek: sıradaki gün, toast, Undo.
- Week'te görevi saate sürüklemek, alt kenarını uzatmak.
- Bir toplantıyla doluluk.
- Telefonda hızlı ekleme ve DateSheet.

## 12. Dilimler

1. **Saat ve süre:** veri, seçici, satır, gün içi sıra, Week ve Day'de bloklar ve sürükleme, Outlook/Google, bildirim, MCP.
2. **Doluluk:** hesap, gün başlıkları, Workday ayarı.
3. **Tekrar:** kural, bitirme, seçici, görünüş, takvim, MCP.
4. **Yazınca anlama ve ekleme bildirimi:** saat, süre, tekrar, `p1`, `#`; telefonun hızlı eklemesi; Show.
5. **Today'in özeti.**

## 13. Kararlar (onaylı)

4 Aralık'ta sohbette numaralı sunuldu; kullanıcı hepsini onayladı ("hepsi uygun"). 10. madde daha önce ayrıca onaylanmıştı. Öneriler benimdi.

**Saat ve süre**
1. Saat ve süre `due`dan ayrı alanlardır (`time`, `duration`); saat `due`da olsa eski sürümler tarihi siler.
2. Saat yereldir: İstanbul'da 10:00 olan görev Londra'da da 10:00'dır (Todoist gibi).
3. Tarih seçicinin altında Time ve Repeat düğmeleri; güne tıklamak bugünkü gibi seçip kapatır.
4. Week ve Day'de sürükleyince saat, alt kenarı çekince süre verilir (kayıtlardaki gibi).
5. Gün içinde önce saatliler ve etkinlikler, sonra saatsizler; saati geçen görev Today'de kalır, saati kırmızı olur.
6. Sunucudaki space'te saatinde bildirim gider; 09:00 bildirimi kalır.
7. Outlook ve Google'a saatli etkinlik olarak gider, süresizse 30 dakika; takvimde saat değişirse geri gelir.

**Doluluk**
8. Sayılanlar: o günün Mine görevleri (açıklar ve o gün bitenler), saatli etkinlikler ve toplantılar. Görev bitince sayı düşmez.
9. Sayılmayanlar: gecikmiş görevler, kartlar, kayıtlar, tüm gün etkinlikleri.
10. Süresiz görev 0 sayılır, yanında kaç tane olduğu yazar: `· 2 with no duration`.
11. Workday Settings › Calendars'ta, varsayılan 8 saat Pazartesi–Cuma; hafta sonu yalnız toplam.
12. List'te, Week ve Day başlığında, telefonda gün başlığının altında; yalnız Mine'da.

**Tekrar**
13. Kurallar 4.1'deki tablo; bitiş yok.
14. Bitince kuralın bugünden sonraki ilk gününe geçer; kaçanlar birikmez, alt görevler yeniden açılır.
15. Toast `Done · next Fri 11 Dec` ve Undo.
16. List'te tek satır; Week ve Month'ta ilerideki günler soluk, yalnız bakmak için; takvime yalnız sıradaki gün gider.
17. Kural dosyada İngilizce kelimeyle yazılır (`every weekday`), RRULE değil.

**Yazınca anlama**
18. Yeni çip satırı yok: okunan kelime işaretlenir, kendi çipine geçer, × geri alır.
19. Tek saat bugündür, geçmişse yarın; tek sayı (`10`) ve `p4` okunmaz.
20. `#` yazınca `@` gibi seçici, bütün space'lerin listeleri; telefonun hızlı eklemesi de aynısını okur.

**Ekleme bildirimi ve özet**
21. Görev yazıldığı yerde görünmüyorsa (başka liste, başka gün, süzme, kapalı bölüm) bildirim ve Show.
22. Özet Tasks başlığının altında, yalnız açılış hâlinde (Mine, süzme yok); telefonda Mine'ın altında.
23. Sırası: bugün, sıradaki, geciken, okunmamış mention; her parça tıklanır, kurallarla hesaplanır, AI yok.
23a. 7 Aralık, özet baştan (7.2): sekiz madde sohbette numaralı sunuldu, kullanıcı listeyi bir bütün olarak onayladı ("Evet, yap"). Kurallar ve örnekler benim önerimdi. Kullanıcıdan gelenler: liste adları şart; dış takvimleri çok kullandığı için toplantılar özette olsun, ama yalnız toplantının kendisi (davetli, link yok); P1 ve saat kullanmasa da başkaları için kalsın.
23b. 7 Aralık: kullanıcı "az task varsa onların da ne olduklarını yazar mısın" dedi; 5 ve altı görev adıyla, liste adları o zaman yazmaz, P1 adın yanında, yarın da aynı kural, toplantılar adıyla yazılmaz (sıradaki zaten yazıyor); telefon da üç liste adı yazar ("telefonda kaç satır olduğu önemli değil, saçma sapan olmasın yeter"). Öneriler benimdi, örneklere bakıp "Evet, yap" dedi. Saatli görev adıyla yazılınca saatinin yanına gelmesi ve Next'te tekrar edilmemesi, denerken görülen tekrarın düzeltmesi.

**Sıra**
24. Dilimler 12. bölümdeki sırayla.

**Türkçe**
25. 10 Aralık: sesle ekleme konuşulurken yazınca anlamanın Türkçe de okuması önerildi (benim ve Fable'ın önerisi), kullanıcı "Evet, ekle" dedi. Okunan kelimelerin listesi (5.1) benim önerimdi: İngilizcede okunan her şeyin Türkçesi, sık ekleriyle. `saat 3'te` 15:00'tir: 03:00 ile 15:00 sorulunca kullanıcı "15:00 olsun" dedi; 1–6'nın öğleden sonra, 7–12'nin yazıldığı gibi olması benim önerimdi.

## 14. Dışarıda bırakılanlar (onaylı, 4 Aralık)

- **Kartlarda ve kayıtlarda saat, süre, tekrar.** Önce görevler; kayıtların takvimde zaten saati var.
- **Zamanlı hatırlatıcı** ("işten 30 dk önce"). Fable önerdi; bugünkü Remind dürtmedir, zamanlı hatırlatıcı ayrı bir iştir.
- **Tekrarın bitişi** ("until", "10 kez").
- **Tekrarın takvime seri olarak gitmesi.** Yalnız sıradaki gün gider.
- **Re-plan** (kaçan blokları boş saatlere kaydırmak), focus timer, zaman takibi.
- **Kişisel space'te son tarih bildirimi.** Bugün de yok.

## 15. PLAN'da değişecekler

- **3:** Todo satırındaki "Tekrar ve hatırlatma v1'de yok" → tekrar var, hatırlatıcı yok.
- **4.3:** görev alanlarına saat, süre, tekrar; "Klavye öncelikli hızlı ekleme (düz alanlarla)" → yazınca anlama; `recurrence` maddesi; doluluk ve özet Tasks maddesine.
- **4.9:** telefonda DateSheet, hızlı ekleme, gün başlığı.
- **4.13:** saatli görev takvime saatli gider.
- **6:** yeni aşama satırı; Roadmap'te kart ve dilim alt görevleri.
