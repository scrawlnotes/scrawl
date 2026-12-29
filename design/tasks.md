# Tasks: tek görev ekranı

Durum: 28 Kasım 2026'da kullanıcı Filters & Labels sayfasını kullanışsız buldu: yalnız ad ve sayı gösteren bir dizin, iş hep bir tık ötede. Bu ekranlar için Todoist'e uyma zorunluluğunu kaldırdı. 1 Aralık'ta kararlar: tek görev ekranı Scheduled'in kendisi olur ve adı **Tasks** olur; kimin işlerini gösterdiği başlıkta yazar; süzme ve sonda No date bölümü gelir; Filters & Labels sayfası kalkar. Mockup onaylı: `design/scheduled-filters.html` (dokuz görünüm). Bu belge `design/filters.md`'nin 4. bölümünün ve 13'teki "Today ve Upcoming'de süzme yok" kararının yerine geçer; liste ve panodaki yerinde süzme (filters.md 2 ve 3) değişmez.

Dört dilim de kodda (1–2 Aralık). 1 Aralık'ta dört karar daha verildi (13. bölüm). PLAN'a işlendi (4.1, 4.3, 4.4, 4.9); Roadmap'te ROA-406, dilimler alt görevleri.

29 Aralık'ta takvim Tasks'ten ayrıldı: kenar çubuğunda ve telefonun tab bar'ında kendi yeri vardır, Tasks yalnız listedir (`design/calendar-and-menus.html`, PLAN 4.3). Aşağıda List / Calendar düğmesini anlatan yerler o günden önceki hâlidir.

## 1. Kapsam

### 1.1 Bugün

- **Scheduled** bütün space'lerdeki tarihli işleri güne göre gösterir, ama yalnız kişinin kendi işlerini; süzme yoktur, tarihsizler görünmez.
- **Filters & Labels** her yerdeki işleri süzen bir dizindir: altı hazır filtre ve etiketler, her satırda ad ve sayı. Tıklanan satır ayrı bir sekmede, listelere göre gruplu düz bir liste açar.
- İki ekran "benim işim" sözünü farklı tanımlar (7.1). Sayılar bu yüzden birbirini tutmaz.

### 1.2 Ne değişir

- **Ad:** Scheduled'in adı Tasks olur; kenar çubuğunda, sekmede, telefonun tab bar'ında.
- **Kapsam:** başlığın yanında hep yazan bir düğme, açılışta **Mine**. Mine, Given to others, Given to nobody, Everyone ve tek tek kişiler.
- **Süzme:** başlıkta Search ve Filter; Filter'da Labels, Priority ve In.
- **No date:** listenin sonunda, kapalı gelen bölüm.
- **Dizilim:** kapsam Mine değilken By day (varsayılan) ya da By person.
- **Kayıtlı filtre ve etiket görünümü** bu ekranın kaydedilmiş hâlidir; ayrı görünüşleri kalkar.
- **Filters & Labels** sayfası, New filter sekmesi ve altı hazır filtre kalkar.

### 1.3 Ne yapmaz

- Liste ve panodaki yerinde süzme değişmez.
- Koleksiyon değişmez.
- Kenar çubuğundaki `3 · 20` sayısı değişmez: yalnız Mine'ın tarihlilerini sayar.
- Tarihsiz bir görevi takvimde güne sürüklemek yok.
- Sorgu dili yok.

### 1.4 Başka ürünlerde

- Asana (My Tasks) ve Linear (My Issues): tek "benim işlerim" ekranı, üstte süzme.
- Things, Apple Reminders, Microsoft To Do: akıllı listeler doğrudan kenar çubuğunda.
- Filtreleri bir dizin sayfasının arkasına koyan yalnız Todoist.

## 2. Ekran

### 2.1 Başlık

Soldan sağa: `Tasks`, kapsam düğmesi (`Mine ⌄`), `List | Calendar`, kapsam Mine değilken `By day | By person`, sağda Search, Filter, Add task.

### 2.2 Kapsam

| Seçim | Ne gösterir |
|---|---|
| Mine | Kişinin işleri (7.1). Açılıştaki hâl |
| Given to others | Başkasına ya da başkasının ajanına verilmiş olanlar |
| Given to nobody | Kimseye verilmemiş olanlar |
| Everyone | Hepsi |
| Bir kişi ya da ajan | Yalnız ona verilenler |

- Düğme tıklanınca menü açılır; seçilen, başlığın yanında yazılı kalır.
- Kişisi olan bir space yokken düğme görünmez: her şey kişinindir, seçilecek bir şey yoktur.
- Tek seçimdir.
- Kişiler: bu cihazdaki space'lerin kişileri ve ajanları, ada göre; kişinin kendi ajanı `Claude Code · Kaan` gibi.

### 2.3 Filter

- **Labels:** bütün space'lerin etiketleri tek listede, en çok kullanılan üstte. Eşleşme ada göredir: `in-progress` iki space'te varsa tek satırdır, ikisi birlikte gelir.
- **Priority:** p1, p2, p3, None.
- **In:** space'ler ve klasörler.
- **Panoların alanları:** bugünkü filtrelerdeki gibi, çizgiyle ayrı.
- **Due yok:** liste zaten güne göre. Eski bir kayıtlı filtrede Due varsa çipi görünür ve kaldırılabilir; menüde yoktur.
- **Saved:** menünün altında kayıtlı filtreler; tıklanınca kendi sekmesinde açılır. Satırın sağ tıkı: Add to favorites, Rename, Delete.
- Çipler, `+ Filter`, `Clear` ve Search listedeki gibi (filters.md 2.2–2.3).

### 2.4 Liste, açılıştaki hâl

Bugünkü Scheduled: Overdue ve Reschedule, Today (boşken de), günler, boş gün satırları, gün altında "+ Add task", etkinlikler, kayıtlar, bugün bitenler. Tek ek sondaki No date bölümüdür.

### 2.5 Liste, açılıştaki hâlden çıkınca

Kapsam Mine değilse ya da Filter'da ya da Search'te bir şey varsa:

- Yalnız eşleşen günler görünür; Today boşsa o da görünmez.
- Boş gün satırları ve gün altındaki "+ Add task" çıkmaz. Başlıktaki Add task durur.
- Takvim etkinlikleri ve koleksiyon kayıtları gizlenir.
- No date açık gelir.
- Başlığın altında satır: çipler, `+ Filter`, çip varsa `Clear`, sonda `Save as filter`.
- Hiçbir şey eşleşmezse: "No tasks match the filter." ve altında "Take something off the filter, or clear it."

### 2.6 No date

- Açık görevler ve bitmemiş kartlar, tarihi olmayanlar. Başlıkta sayı.
- `space › liste` başlıklarıyla gruplu, kenar çubuğundaki sırayla; grupta öncelik, sonra listedeki sıra.
- Açılıştaki hâlde kapalı gelir; açık mı kapalı mı olduğu bu cihazda kalır.
- Satır, görev satırının aynısıdır. Tarih verilen görev gününe çıkar.

### 2.7 By person

- Kapsam Mine değilken görünür; varsayılan By day.
- Her kişi bir başlık: önce gecikenler, sonra tarih sırasıyla ötekiler, sonda tarihsizler. Tarih satırda yazar, geciken kırmızı.
- Ayrı No date bölümü çıkmaz.
- Seçim bu cihazda kalır, kayıtlı filtreyle de saklanır.
- Takvimde yoktur.

### 2.8 Takvim

- Kapsam ve süzme takvimde de geçerlidir.
- Açılıştaki hâlden çıkılmışsa altta tek satır: `5 with no date · Show in List`.

## 3. Kayıtlı filtre

- **Save as filter:** ad sorar (seçimlerden üretilmiş olarak dolu). Kapsam, süzme ve dizilim birlikte saklanır. Filtre Saved'a girer; Add to favorites kutusu boş gelir.
- **Favorites'a hiçbir şey kendiliğinden girmez:** yalnız kişi yıldızlarsa.
- **Açılınca:** aynı ekran, başlıkta filtrenin adı. Bir şey değişince satırın sonunda Save ve Revert.
- **Nerede durur:** Filter menüsünde Saved altında; yıldızlıysa ayrıca Favorites'ta.
- **Eski filtreler:** kapsamı yazılmamış eski bir filtre Everyone ile açılır; bugün de herkesinkini gösteriyordu.

## 4. Etiket

- **Bakmak:** Filter › Labels.
- **Favorites'taki etiket:** ekranı o etiket seçili ve Everyone ile açar, başlıkta etiketin adı ve space'i.
- **Edit labels:** etiket seçicinin altında, bugünkü gibi.
- **Etiketi yıldızlamak:** bugün yıldız Filters & Labels satırındaydı. Sayfa kalkınca Labels penceresinde (Edit labels) her etiketin satırına yıldız gelir; telefonda etiketin sheet'inde Add to favorites satırı. Var olan etiket yıldızları çalışmaya devam eder.

## 5. Telefon

- **Tab bar:** Scheduled yerine Tasks.
- **Başlık:** `Tasks`, altında kapsam (`Mine ⌄`); sağda süzme simgesi ve ···.
- **Kapsam:** dokununca sheet: dört seçim ve People.
- **Filter sheet'i:** Labels, Priority, In; altında Saved.
- **Çipler:** List, Day, Month satırının altında, yana kayar.
- **··· menüsü:** Group (By day, By person; kapsam Mine değilken), Save as filter.
- **Day ve Month:** yalnız kapsam ve süzme uygulanır.
- **Browse:** Filters & Labels satırı kalkar; Favorites kalır.

Kodlarken mockup'a göre netleşenler (2 Aralık):

- **Başlık:** sağda süzme simgesi (seçili ölçüt sayısıyla) ve ···; kapsam başlığın altında. Kişisi olan bir space yokken kapsam yoktur, yerinde bugünkü gibi tarih yazar.
- **Kapsam sheet'i:** adı Show.
- **··· menüsü:** By day / By person (kapsam Mine değilken), Save as filter (açılıştaki hâlde değilken), Reschedule overdue (geciken varken). Gösterecek bir şey yoksa ··· görünmez.
- **Arama:** Filter sheet'inin başındaki arama satırı; başlıkta ayrı arama yok.
- **Kayıtlı filtre ve etiket sayfası:** aynı görünüm. Sayfanın ··· menüsünde önce By day / By person ve değişmişse Revert, sonra Add to favorites, Rename, Delete. Save üst barda.
- **Saved:** Filter sheet'inde soruların altında; dokununca filtrenin sayfası açılır.
- **+:** süzme açıkken süzmenin etiketlerini ve tek seçiliyse önceliğini alır; süzme gizliyorsa "Added to Inbox. The filter hides it."

## 6. Kalkanlar

- Filters & Labels sayfası: kenar çubuğunda, telefonda Browse'ta, aramada yer adı olarak.
- New filter sekmesi.
- Altı hazır filtre (8.3).
- Kayıtlı filtrenin ve etiketin listelere göre gruplu düz görünüşü.
- Durum çubuğundaki "n filters, n labels".

## 7. Kurallar

### 7.1 "Benim işim": tek tanım

Bugün iki tanım var:

- `isMyWork` (Scheduled): bana ya da ajanıma verilen; kimseye verilmemişse benim ya da ajanımın açtığı; kişisel space'te her şey.
- `isMine` (filtreler): yalnız id'si ben olan. Kendi ajanıma verdiğim iş bu yüzden "Given to others" sayılıyor.

Yeni kural: `me` sorulan her yerde `isMyWork` geçerlidir. `others`: birine verilmiş ve benim işim değil. Kişisel space'te her şey benimdir, hiçbir şey başkasının değildir.

- Bu, liste ve panodaki Given to › Me'yi de değiştirir: kendi ajanıma verdiklerim ve kimseye vermeyip benim açtıklarım da gelir (1 Aralık kararı).

### 7.2 Alt görevler, kayıtlar, etkinlikler

- **Kart ve kayıt alt görevleri:** kapsama uyar (kişisi ve açanı var). Kimseye verilmemişse kartının kişisine bakılır. Etiketi yoktur: Labels seçiliyken görünmez. Priority kendi önceliğine bakar. Search adında arar.
- **Kayıtlar ve etkinlikler:** yalnız açılıştaki hâlde.

### 7.3 Eklemek

- Add task ve telefonda + bugüne ekler. Satır bu cihazda Tasks'tan en son görev eklenen listeyle açılır, hiç eklenmemişse ya da o liste yoksa Inbox'la (2 Aralık, `design/new-task-place.md` 3.1).
- Süzme açıkken eklenen görev süzmenin seçtiklerini alır (filters.md 2.4); uymuyorsa toast listenin adını söyler: "Added to Inbox. The filter hides it."

## 8. Dosyada

### 8.1 Bu cihazda: `.scrawl/workspace.json`

```ts
interface TasksLook {
  /** Kapsam ve süzme. Kapsam `assignees`'tedir: ['me'] Mine, [] Everyone. */
  /** Dizilim de buradadır: `choices.group`, yazılmamışsa güne göre. */
  choices: FilterChoices;
  /** No date açık. */
  noDate?: true;
}
// Workspace.tasks?: TasksLook
```

- Yoksa açılıştaki hâl: `assignees: ['me']`, başka seçim yok.
- Sync dışıdır, liste ve pano bakışı gibi.
- `labelLooks` kalır: etiket görünümünde eklenen süzme.

### 8.2 Kayıtlı: `.scrawl/filters.json`

- `TaskFilter`'a `group?: 'person'` eklenir; Tasks'in bu cihazdaki bakışı da dizilimi aynı alanda tutar. Bilinmeyen alanlar bugün de korunuyor; eski sürüm dosyayı bozmaz.
- Kapsam var olan `assignees` alanındadır; yeni alan yok.
- `folder` okunur, kullanılmaz (bugünkü gibi).

### 8.3 Hazır filtreler

- Artık eklenmez.
- Var olanlar bir kez temizlenir: kimliği hazır filtrelerden biri olan (`p1`, `p2`, `p3`, `given-me`, `given-others`, `no-date`), seçimleri ve adı değişmemiş, yıldızlanmamış filtre silinir; dosyaya `presets: 2` yazılır. Değiştirilmiş, adı değişmiş ya da yıldızlı olan kalır. Dosyası olmayan kurulumda dosya açılmaz. Sync'li kurulumda temizlik ilk sync turundan sonra yapılır.
- Yapılmazsa herkesin Saved listesinde altı satır kalırdı (1 Aralık kararı).

### 8.4 Favoriler

- Değişmez. `{ filter }` ve `{ label, space }` yıldızları olduğu gibi çalışır.

## 9. Ajan ve sunucu

- Ajanın araçları değişmez: `tasks` ve `cards` zaten kişiye, etikete ve tarihe göre süzüyor; `.scrawl/` ajana kapalı.
- Sunucuda veri değişmez. App şablonlarının metinlerinde "Scheduled" geçiyor (core); sunucu `create` ile app kurarken bu metinleri yazdığı için son dilimden sonra sunucu yayını gerekir.
- Yeni yetki, yeni ağ isteği, yeni saklanan veri yok.

## 10. Kodda

- **core**
  - `people.ts`, `filters.ts`: `givenMatches` `me` ve `others` için `isMyWork`'e bakar; görevin ve kartın açanı da verilir. `isMine` kalkar ya da yalnız mention'da kalır.
  - `filters.ts`: `presetFilters` ve `addPresetFilters` kalkar; bir kezlik temizlik (8.3). Tarihsizleri yerine göre gruplayan ve kişiye göre dizen iki küçük fonksiyon.
  - `vault.ts`: `Workspace.tasks` (okuma, yazma).
- **web**
  - `Upcoming.tsx`: başlıkta kapsam düğmesi, Search, Filter ve By day | By person; çip satırı; No date bölümü; açılıştaki hâlden çıkınca 2.5; By person; takvimin alt satırı. `title`, `choices`, `onChange` ve `end` alır: kayıtlı filtre ve etiket sekmeleri de bu bileşendir.
  - `FilterBar.tsx`: `FilterPlace`'e Due'yu menüden çıkaran işaret; menünün altında Saved; kapsam menüsü (Given to adımının satırları yeniden kullanılır).
  - `Tasks.tsx`: `FilterPage` kalkar.
  - `FiltersPage.tsx`: `FiltersAndLabels` kalkar; `SaveFilterDialog` kalır.
  - `App.tsx`: `myTasks`/`myBoards` yerine kapsam ve süzmeyle hesaplanan liste; alt görev ve kayıtların 7.2'ye göre süzülmesi; filtre ve etiket sekmelerinin yeni bileşenle çizilmesi; `FILTERS` ve `NEW_FILTER` sekmeleri açılışta kapanır (`TODAY` gibi); durum çubuğu.
  - `Sidebar.tsx`, `Search.tsx`: Filters & Labels satırı ve yer adı.
  - `PhoneUpcoming.tsx`, `Phone.tsx`: başlık, kapsam sheet'i, Filter sheet'i ve çipler (listedekiler), ··· menüsü, No date; Browse'tan satır.
  - `session.ts`: `lookAtTasks`; hazır filtrelerin yazıldığı iki yer.
  - `labels.tsx`: Labels penceresinde satıra yıldız.
  - `FiltersPage.tsx`: `SaveFilterDialog`'da Add to favorites boş gelir.
  - `i18n/en.ts`: `side.scheduled` Tasks olur; `tasks.defaultList` ve `create.listName` Task list olur; yeni metinler; kalkanların metinleri silinir.
- **Metin**
  - Help: 49 dosyada "Scheduled" geçiyor, dördünde "Filters & Labels". Tek tek bakılır: Content ve Field service app'lerinde Scheduled bir sekme ve durum adıdır, onlar kalır.
  - core'daki app şablonları: 30 dosya, aynı şekilde.
  - CHANGELOG'daki eski satırlara dokunulmaz.

## 11. Testler

- **core:** `me` ve `others`'ın yeni tanımı (kendi ajanım, kimseye verilmemiş ve benim açtığım, başkasının ajanı, kişisel space); kapsamı yazılmamış eski filtrenin Everyone okunması; hazır filtre temizliği (değişmemiş silinir, değişmiş ve yıldızlı kalır, ikinci kez çalışmaz); tarihsizlerin yerine göre gruplanması; kişiye göre dizilim; `Workspace.tasks` okuma ve yazma.
- **e2e** (bugünkü `c-tasks-more.spec.ts` 208. satırdaki Filters & Labels testi yerine): açılışta Mine ve kapalı No date; Given to others'ta başkasının işi ve açık No date; etiket seçince çip ve Everyone'a geçince ötekiler; Save as filter, Saved'da ve Favorites'ta görünmesi; By person; telefonda kapsam ve Filter sheet'i.
- **Elle:** her görünüm mockup'la yan yana, bilgisayarda ve telefonda; açık tema.

## 12. Dilimler

1. **Tasks, bilgisayarda:** tek "benim" tanımı; ad ve yeni listenin önerilen adı; kapsam düğmesi; Search ve Filter; No date; açılıştaki hâlden çıkınca 2.5; takvim.
2. **Kayıtlı filtre ve By person:** Save as filter, Saved, Save ve Revert; filtre ve etiket sekmeleri bu ekrana geçer; Favorites'taki etiket Everyone ile; By person.
3. **Telefon:** başlık, kapsam ve Filter sheet'leri, çipler, ··· menüsü, No date.
4. **Kaldırma ve metin:** Filters & Labels, New filter, hazır filtre temizliği; Labels penceresinde yıldız; Help, şablon metinleri, PLAN; e2e.

Her dilim kendi başına yayınlanır. 1–3 arasında Filters & Labels yerinde durur; 4. dilimde kalkar.

## 13. Kararlar (1 Aralık)

- **Ad:** Tasks.
- **Görev listesinin önerilen adı:** yeni liste bugün "Tasks" adıyla öneriliyor (`tasks.defaultList`, `create.listName`); ekranla karışmasın diye "Task list" olur. Var olan listelere dokunulmaz.
- **Kapsam:** açılışta Mine, başlıkta yazar.
- **Tek "benim" tanımı:** liste ve panodaki Given to › Me de buna geçer (7.1).
- **Etkinlik ve kayıtlar:** açılıştaki hâlden çıkınca gizlenir.
- **Kayıtlı filtreler:** Filter menüsünde Saved altında.
- **Dizilim:** seçimli; By day varsayılan, By person seçenek.
- **Favorites'taki etiket:** Everyone ile açılır.
- **Hazır filtreler:** bir kez temizlenir (8.3).
- **Favorites:** hiçbir şey kendiliğinden girmez; Save as filter'da kutu boş gelir.
- **Bildirim ve Open Tasks:** son tarih bildirimi ve başlangıç sayfasındaki Open Tasks ekranı hep açılıştaki hâliyle açar (Mine, süzme yok), cihazda ne bırakılmış olursa olsun; bildirimin anlattığı iş hep görünür.

## 14. PLAN'da değişecekler

- 4.1 kenar çubuğu, sekme ve başlangıç sayfası: Scheduled yerine Tasks; Filters & Labels çıkar.
- 4.3: "Scheduled (20 Kasım)" maddesi Tasks olarak baştan; "Filters & Labels" maddesi kalkar, yerine kayıtlı filtre; "Favorites" maddesinde yıldızın yeri.
- 4.3, 4.4, 4.6, 4.10 ve takvim bölümlerinde Scheduled geçen cümleler.
- 4.9 telefon: tab bar, Tasks sayfası, Browse.
- Aşama tablosu değişmez. Roadmap'te fazsız tek kart, dilimler alt görevleri.
