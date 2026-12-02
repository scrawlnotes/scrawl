# Yeni görevin yeri

Durum: 2 Aralık 2026, onaylı; PLAN'a işlendi (4.3 Tasks ve 7. aşamanın Kartlar ve görevler maddesi). 3.2'deki ilk listeye düşme, listesiz space'teki cümle, toast, eski görevlerin taşınmaması ve yolun tutulması benim önerilerimdi; kullanıcı tasarımla birlikte onayladı. 3.3'teki soru açık kaldı, düğme bugünkü gibi. Sağlık Bakanlığı'ndaki ekip yalnız kurumun sunucusundaki space'i kullanıyor, Personal boş duruyor. Tartışmada (Fable'ın görüşü de alındı) sorunun Personal'ın kendisi değil, uygulamanın görevleri kendiliğinden oraya yazması olduğu görüldü. Kullanıcının kararları: Add task son eklenen listeden başlar (kişinin seçtiği varsayılan liste yerine). Bir sunucu space'ine katılırken "Personal'ı da bu sunucuya al" diye sorulmaz; bu benim önerimdi, kullanıcı onayladı. Neden: sunucuya giden içerik sürümlerinde ve yedeklerde kalır, kişi geri alamaz. Mockup gerekmiyor: görünen tek yeni şey 3.2'deki cümle, o da uygulamada var.

## 1. Kapsam

### 1.1 Bugün

- **Tasks'tan ekleme:** dört yer satırı Inbox'la açar: başlıktaki Add task, telefondaki +, günün altındaki + Add task ve takvimdeki gün (`App.tsx:2143`, `Upcoming.tsx:411, 546, 1190`, `PhoneUpcoming.tsx:305`). Altta görevin gideceği liste yazar, tıklayınca bütün space'lerin listeleri seçilir. Satır açıkken seçilen liste durur; Cancel ya da sayfa yenilenince yine Inbox gelir.
- **Kayıttan ekleme:** kaydın Cards and tasks bloğundaki + Add task'ın seçicisi yoktur, hep Inbox'a yazar (`Collection.tsx:1973`, `PhoneCollection.tsx:1316`). Bu blok 8 Ekim'de, space'lerden önce yazıldı. Kayıt paylaşılan bir space'teyse görev kişinin Personal'ında kalır ve başka bir space'teki kayda bağlanır. Ekip arkadaşı kayda bakınca görevi görmez. Bağların space dışına çıkmaması kuralına da uymaz (TaskComposer kaydı listenin space'inden seçtirir, To task notun space'indeki listeleri gösterir).

### 1.2 Ne değişir

- Tasks'tan eklenen görev bu cihazda en son eklenen listeden başlar.
- Paylaşılan space'teki kaydın + Add task'ı görevi o space'teki bir listeye yazar.

### 1.3 Ne çözer

- Kurumsal space'te çalışan kişi listeyi bir kez seçer; sonraki görevler oraya gider. Bugün her seferinde değiştirmesi gerekiyor, unutursa görev kimsenin görmediği Inbox'a düşüyor.
- Kurumsal space'teki bir kayda eklenen görevi ekip görür, atanabilir, bildirimi gider.

### 1.4 Ne yapmaz

- Personal kalkmaz, gizlenmez. Sunucuya taşınması önerilmez; isteyen bugünkü gibi Settings'ten taşır.
- Kişinin seçtiği varsayılan liste ayarı yok.
- Bir listenin kendi satırından eklemek değişmez; orada liste zaten belli.
- Tasks'taki süzmenin In seçimi yeri belirlemez.
- Ajan değişmez: listesiz görev bugünkü gibi kişisel space o sunucudaysa oradaki Inbox'a gider, değilse liste ister.
- Bugüne kadar Inbox'a düşmüş görevler taşınmaz; kişinin kendisi Move to ile taşır. (Benim önerim.)

## 2. Kullanım

### 2.1 Yalnız kurumsal space'i kullanan

1. Tasks'ta Add task. Altta Inbox yazar.
2. Ona tıklar, Bakanlık başlığının altındaki Görevler'i seçer, yazar, Enter. Görev eklenir; satır aynı listede açık kalır (bugünkü gibi).
3. Ertesi gün Add task: altta "Görevler · Bakanlık" yazar. Yazar, Enter. Listeyi değiştirmez.
4. Telefonda ilk Add task yine Inbox'la açılır; bir kez seçince orada da kalır.

### 2.2 İkisini birden kullanan

1. Son görevi ekip listesine yazmıştır. Kendine bir hatırlatma yazmak için Add task'a basar; altta ekip listesi yazar.
2. Inbox'ı seçip yazar. Bundan sonra Add task Inbox'la açılır.
3. Altı görmezse hatırlatma ekip listesine gider. Tasks'teki satırın altında görevin space'i yazar, görev oradan Move to ile taşınır. Son eklenen listenin bedeli bu.

### 2.3 Yalnız Personal'ı kullanan

- Listeyi hiç değiştirmiyorsa bir şey değişmez, hep Inbox.
- Bir kez "Work" listesine yazarsa sonraki Add task "Work" ile açılır.

### 2.4 Kayıt

1. Kurumsal space'teki Companies'te bir kaydı açar, Cards and tasks'ta + Add task, yazar, Enter.
2. Görev son eklediği "Bakanlık › Görevler"e gider, kaydın altında görünür. Toast: "Task added to Görevler".
3. Ekip arkadaşı kaydı açınca görevi görür.

## 3. Davranış

### 3.1 Add task'ın başladığı yer

- Satır, bu cihazda Tasks'tan en son görev eklenen liste ve bölümle açılır.
- **Sayılır:** Tasks'in dört ekleme yerinden eklenen her görev. Satır açıkken art arda eklenenlerin sonuncusu kalır.
- **Sayılmaz:** liste seçip Cancel; bir listenin kendi satırı; kayıttan, nottan (To task) ya da karttan ekleme; ajanın yazdığı.
- **Inbox'tan başlar:** hiç eklenmemişse; liste silinmiş, çöpe gitmiş, adı değişmiş ya da taşınmışsa (yolu tutulur); space'i bu cihazdan kaldırılmışsa. Bölüm yoksa listenin kendisinden başlar.
- Her cihaz kendininkini tutar.
- Süzme açıkken eklenen görev bugünkü gibi süzmenin etiketlerini ve önceliğini alır. Süzme görevi gizlerse toast zaten görevin eklendiği listenin adını söylüyor (`filter.hidden`); `design/tasks.md` 7.3'teki "Added to Inbox" metni buna göre düzeltilir.

### 3.2 Kaydın + Add task'ı

- **Personal'daki kayıt:** Inbox, bugünkü gibi.
- **Paylaşılan space'teki kayıt:** son eklenen liste o space'teyse oraya, bölümüyle. Değilse o space'in liste seçicisinde ilk görünen listesine.
- Ekleyince toast: "Task added to {list}" (`toTask.added`, To task'ın metni). Blok görevin hangi listede olduğunu göstermiyor; nereye gittiği böyle görünür.
- **O space'te görev listesi yoksa** ekleme satırının yerinde To task'taki cümle durur: "There is no task list in this space yet. Create one from the + button." (`toTask.none`).

### 3.3 Açık soru

- Birden çok space varken alttaki düğmede "Inbox" yalnız başına yazıyor; Personal'da olduğunu söylemiyor. "Personal" eklensin mi? Bugünkü kural, Personal'daki şeyin yerinde space adı yazmamak; Personal eklemek bu kuralı bozar. Eklenirse önce mockup çizilir.

## 4. Veri

`.scrawl/workspace.json`, Tasks bakışı; sync dışı, her cihazın kendisinde:

```ts
interface TasksLook {
  choices: FilterChoices;
  noDate?: true;
  /** Tasks'tan en son görev eklenen yer. Yoksa Inbox. */
  addTo?: { list: string; section: string | null };
}
```

- Yeni dosya, yeni ağ isteği, yeni yetki yok. Sunucu ve ajan değişmez.

## 5. Kodda

- **core:** `vault.ts` `TasksLook`'a `addTo`.
- **web, yardımcılar:** iki saf fonksiyon, testleriyle.
  - `addStart(look, places)`: `addTo` hâlâ `places`'te varsa onu, bölümü yoksa listeyi, yoksa `{ list: INBOX_TASKS, section: null }` verir.
  - `recordPlace(dir, look, places)`: kayıt Personal'daysa Inbox; paylaşılan space'teyse `addTo` aynı space'te ve varsa onu, yoksa o space'in ilk listesini, hiç yoksa `null`.
- **web, başlangıç:** `App.tsx:2143`, `Upcoming.tsx:411, 546, 1190` ve `PhoneUpcoming.tsx:305` `INBOX_TASKS` yerine `addStart` kullanır. Telefondaki günün + düğmesi `quickAdd`'e Tasks'ten geldiğini söyler (`tasks: true`).
- **web, yazma:** Tasks'ten gelen eklemelerde (`App.tsx` QuickAdd `onAdd`, `quickAdd.tasks` iken; Upcoming'in composer'ının `onAdd`'i) yer değiştiyse `session.lookAtTasks({ ...look, addTo })`.
- **web, kayıt:** `Collection.tsx:1973` ve `PhoneCollection.tsx:1316` `recordPlace`'i kullanır; `null` ise ekleme satırı yerine `toTask.none`. `CollectionActions` yerleri ve Tasks bakışını verir.
- **i18n:** yeni metin yok.
- **Belgeler (onaydan sonra):** `design/tasks.md` 7.3, PLAN 4.3 ve 7. aşamanın "Kartlar ve görevler" maddesi ("+ Add task ile Inbox'a bağlı görev").

## 6. Testler

- **Birim (web):** `addStart`: `addTo` yok → Inbox; var → o; liste gitmiş → Inbox; bölüm gitmiş → liste. `recordPlace`: Personal → Inbox; aynı space'te `addTo` → o; `addTo` başka space'te → kaydın space'inin ilk listesi; listesiz space → `null`.
- **e2e, `c-tasks-more`:** Add task'ta liste değiştirilip görev eklenir; Add task yeniden açılınca altta o liste yazar. Liste silinince Inbox'a döner.
- **e2e, `h-team`:** paylaşılan space'teki bir kayda + Add task ile eklenen görev o space'in listesinde durur ve öbür kişi kaydı açınca görür.

## 7. Dilim

Tek dilim.
