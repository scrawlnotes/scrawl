# Ajana kartla iş

Durum: 7 Aralık 2026'da onaylandı; kararlar 13. bölümde. Mockup: `design/agent-tickets.html`, aynı gün onaylandı. PLAN 4.3, 4.8 ve 4.12; Roadmap'te fazsız ROA-426 (iki dilim alt görev), 13 B için ROA-427. 1. dilim kodda (7 Aralık); 2. dilim onay bekliyor.

Kaynak: Harrison Chase'in "The unreasonable effectiveness of ticketing systems for agents" yazısı ve altındaki bir yorum (GitHub issue'ları bilet, etiketler durum, iki dakikada bir sıradaki işi alan işçiler). Sohbette Fable'a da danışıldı. Önerilen on maddeden kullanıcı 1–8'i tasarıma aldı; 9 (koleksiyon kaydını ajana vermek) ve 10 (ajanın yazdığı hiçbir şey ajan uyandırmaz kuralının kalması, bugünkü hâl) bu belgede yok.

## 1. Kapsam

### 1.1 Neden

Yazı, bileti insanla ajan arasında üç yönde kullanılan bir araç olarak anlatıyor:

| Yön | Ne çözer | Örnek |
|---|---|---|
| İnsan açar, ajan yapar | İşin kapsamı ve "bitti" ölçütü | Müşteri desteği |
| Ajan açar, insan yapar | Ajanın takıldığı yer, istediği onay | Satış ajanının onay panosu |
| Ajan açar, ajan yapar | Uzun işin bölünmesi, ajanlar arası iş | Factory workstreams |

Scrawl'da bilet zaten var: panodaki kart. Anahtarı (ROA-12), kime verildiği, zaman çizgisi, `brief` metni ve sütun türleri var. Sütun türleri durumdur: `backlog` hazır değil, `active` hazır ya da sürüyor, `review` bir insanın bakmasını bekliyor, `done`, `dropped`. Eksik olan kartın etrafındaki döngü.

### 1.2 Bugün

- **Kişi ajana iş verir:** sunucudaki space'te kartı ajana verince ajan uyanır (`design/agent-wake.md`), kartı okur, yapar, yorum yazar, kartı taşır. Çalışıyor.
- **Ajan kişiye iş bırakır:** ajan kartı Review'a taşıyıp yorumda kişiyi anar; kişiye bir bildirim gider. Sonra bekleyenleri bir arada gösteren bir yer yok.
- **Kişi cevap verir:** kartı Review'dan geri Doing'e taşımak ajanı uyandırmaz. Ajana dönmek için yorumda ayrıca @Claude yazmak gerekiyor.
- **Ajan sıradaki işi alır:** `cards` kimsenin almadığı kartları veremiyor; `assignee` boş kartı süzmüyor.
- **İki ajan aynı kartı alır:** sunucuda bir araç panoyu okur, değiştirir, bütün olarak yazar. Yazarken okuduğu sürüme bakmaz (`apps/server/src/agentfs.ts` `put`): ikinci ajan birincinin aldığını görmeden üstüne yazar.
- **Takım arkadaşı senin ajanına iş verir:** hiçbir şey olmaz. Ajana verilen iş bildirim vermez (`design/notifications.md` 3), ajanı yalnız sahibi uyandırır.

### 1.3 Ne değişir

1. **Durum sütundur.** Ajan şablonu ya da ajan panosu yok; software şablonunun Backlog, Todo, Doing, Review ve Done'ı yeter. Rehber sütun türlerini durum olarak anlatır (7. bölüm).
2. **Ajanı dışarısı çalıştırır.** Scrawl düzenli kontrol, zamanlayıcı ya da worktree kurmaz. Help'te ajanı panodan iş aldıracak kısa bir tarif olur (8. bölüm).
3. **Waiting on you:** Tasks'ta, kişinin bakması gereken kartlar bir arada (3. bölüm).
4. **Geri göndermek uyandırır:** sahibi, ajanına verilmiş kartı Review'dan Backlog ya da Todo/Doing'e taşıyınca ajan uyanır (4. bölüm).
5. **Sıradaki kart:** `cards` `assignee: "none"` alır (6. bölüm).
6. **Kendine alma:** ajan başkasına verilmiş kartı kendine alamaz; sunucuda bir panoya ajanların yazışları sırayla gider (6. bölüm).
7. **Arkadaşın verdiği iş:** biri senin ajanına kart ya da görev verince sana bildirim gelir (5. bölüm).
8. **Rehber:** başkası için yazılan kart "Done when:" satırıyla biter; ajanın kendi bulduğu iş ilk sütuna, kimseye verilmeden düşer (7. bölüm).

### 1.4 Ne yapmaz

- Scrawl ajan çalıştırmaz, model çağırmaz, zamanlayıcı kurmaz.
- Ajanın yazdığı hiçbir şey ajan uyandırmaz; ajandan ajana iş, sıra ve dışarıdaki döngüyle yürür.
- İşi kendisi yapan Approve düğmesi yok. Onay bir taşıma ya da yorumdur; işi ajan yapar.
- Ajan başarı panosu, sayaç ya da ölçüm ekranı yok.
- Space'e ait ortak ajan yok; başkasının ajanını uyandırmak yok.
- Etiketle durum tutmak yok: bir kartın tek durumu vardır, o da sütunudur.
- Koleksiyon kaydı (Support talebi, Incident) ajana verilmez; bu belgede değil.

### 1.5 Başka ürünlerde

- **Linear:** ajan bir uygulama kullanıcısıdır. İş ona verilir (delegate), kişi sorumlu kalır. Ajan durumunu issue'da gösterir.
- **GitHub:** Copilot'a verilen issue işi başlatır, PR'daki yorum devam ettirir.
- **Yazının altındaki kurgu:** etiketler `ready-for-agent → agent-working → agent-review → merged`; işçiler iki dakikada bir öncelik sırasıyla iş alır.

## 2. Kullanıcı gözüyle

Örnekler kullanıcının space'leriyle: Personal space'inde Scrawl/Roadmap panosu (ROA), Klinitra'da Roadmap (KLN).

### 2.1 Kişi ajana iş verir

1. Kaan ROA-443'ü yazar: "Davet linkinin süresi seçilebilsin. Done when: Invite…'da süre seçiliyor, varsayılan 1 hafta."
2. İki yol:
   - Kartı Claude'a verir. Sunucudaki ve Answer in Scrawl'ı kurulu ajan hemen uyanır (bugünkü gibi).
   - Kartı kimseye vermeden Todo'ya koyar. Mac mini'de `/loop 15m` ile çalışan Claude Code sıradaki kartı alır (2.2).
3. Ajan işi yapar, ne yaptığını ve ne kaldığını yorumda yazar, kartı Review'a taşır.

### 2.2 Ajan sıradaki kartı alır

1. Ajan `cards` ile Roadmap'in Todo'sunda kimsenin almadığı kartlara bakar: `column: "Todo"`, `assignee: "none"`. Panodaki sırayla gelir, üstteki önce.
2. İlkini kendine alır ve Doing'e taşır: `save_card` `assignee: "self"`, `column: "Doing"`.
3. Bu arada başka bir ajan almışsa araç reddeder ve kimin aldığını söyler. Ajan sıradakine geçer.
4. Todo boşsa durur.

### 2.3 Ajan takılır ya da bitirir

1. Ajan kartı Review'a taşır, yorumunda @Kaan yazar: "İki yol var: 1 hafta mı, 30 gün mü?"
2. Kaan'a bildirim gelir (bugünkü gibi). Kart Tasks'ta **Waiting on you**'ya girer ve orada kalır.

### 2.4 Kişi cevap verir

- **Onaylar ve kapatır:** Waiting on you'daki kutuyu işaretler, kart Done'a gider. Ajan uyanmaz.
- **Geri gönderir:** kartı açar, "1 hafta, 30 gün de seçenek olsun" yazar, kartı Doing'e taşır. Ajan uyanır, yorumla birlikte (4. bölüm). @Claude yazmak gerekmez.
- **Kendisi yapar:** kartı kendine verir. Kart, bitene kadar Waiting on you'da kalır.

### 2.5 Takım arkadaşı Kaan'ın ajanına iş verir

1. Mert ROA-450'yi "Claude Code (KAAN-PC) · Kaan"a verir.
2. Kaan'a bildirim: "📋 ROA-450 Export to CSV" ve altında "Mert gave it to Claude Code (KAAN-PC) · Roadmap · Scrawl".
3. Ajan uyanmaz. Kaan isterse yorumda @Claude yazarak başlatır; ya da ajan kendi döngüsünde `assignee: "self"` ile bulur.

## 3. Waiting on you

### 3.1 Ne girer

Bitmemiş kartlar, iki yoldan biriyle:

- **Review'da ve senin işin:** review türünde bir sütunda ve `isMyWork` (sana ya da ajanına verilmiş; kimseye verilmemişse sen ya da ajanın açmış). Mert'in kod incelemesi için Review'a koyup sana verdiği kart da girer.
- **Bir ajanın sana verdiği:** sana verilmiş ve son atamayı bir ajan yapmış (zaman çizgisindeki son `assign` kaydı bir ajanın). Hangi sütunda olursa olsun.

Bitince, Review'dan çıkınca ya da başkasına verilince çıkar.

### 3.2 Nerede

- Tasks'ın açılıştaki hâlinde: kapsam Mine, Filter ve Search boş, List görünümü. Calendar'da, başka kapsamda ve süzmede yok; oralarda kart bugünkü gibi gününde ya da No date'te durur.
- Listenin en üstünde, Overdue'nun üstünde. Başlık: `Waiting on you` ve sayı.
- Boşken hiç görünmez. Katlanmaz.
- Waiting on you'daki kart gününde ve No date'te ikinci kez görünmez.
- Telefonda aynı yerde: Mine'ın, özetin ve List/Day/Month'un altında, listenin başında.

### 3.3 Satır

- Kart satırı (kare kutu, anahtar, başlık, etiketler), bugünkü gibi. Kutu kartı Done'a taşır, satır kartı açar.
- Başlığın altında tek satır: kartı bırakanın yüzü ve adı, son yorumu, kesilmiş. Yorum yoksa "moved it to Review" ya da "gave it to you".
  - Bırakan: Review'a taşıyan (son `move` kaydı) ya da kartı sana veren (son `assign` kaydı).
- Sağda (bilgisayarda): sütunun adı ve yeri (`Review · Scrawl › Roadmap`), ne zamandır beklediği (`5h`, `yesterday`, `3 days`). Telefonda bunlar ikinci alt satırda.
- Sıra: en uzun bekleyen üstte. Bekleme, Review'a girdiği ya da sana verildiği andan sayılır.

### 3.4 Özet ve sayı

- Tasks'ın özetine bir parça: `3 cards wait on you.` Tıklanınca gruba kaydırır. Waiting on you boşken parça yok.
- Kenar çubuğundaki `8 · 6` değişmez.

## 4. Geri göndermek uyandırır

- **Ne zaman:** bir kart, verildiği ajanın sahibi tarafından review türündeki bir sütundan backlog ya da active türündeki bir sütuna taşınınca.
- **Ne zaman değil:** Done'a ya da Dropped'a taşıyınca; başka birinin ya da bir ajanın taşımasında; kart bir kişiye verilmişse.
- **Ajana giden:** sahibinin, kart Review'a girdikten sonra yazdığı son yorum. Yoksa yorum yok, ajan kartın yorumlarını okur.
- **Metin:** `Kaan moved ROA-443 "Davet linkinin süresi" on the board Roadmap (space Scrawl) on the Scrawl server scrawl.kaanarslan.dev back to Doing from Review:` ardından yorum alıntısı ve `Read the card with cards (…), do what Kaan asks, and say what you did and what is left with comment (…), writing @Kaan in it.`
- **Bir yazışta bir uyandırma:** aynı yazışta atama, geri gönderme ve anma varsa tek uyandırma olur; atama öne geçer, sonra geri gönderme, sonra anma. Geri göndermenin metni yorumu zaten taşır.
- Webhook'la da ChatGPT'nin MCP Events'iyle de gider; gövdenin alanlarında `kind: "back"`.

## 5. Arkadaşın verdiği iş

- Bir kişi ya da onun ajanı senin ajanına kart ya da görev verince sana bildirim gelir.
- Sen ya da kendi ajanların verince gelmez.
- Metin: başlık bugünkü gibi (`📋 ROA-450 Export to CSV`), altında `Mert gave it to Claude Code (KAAN-PC) · Roadmap · Scrawl`. Dokununca kart açılır.
- Settings › Notifications'ta Assignments'a bağlıdır.
- Ajanı uyandırmaz: ajanı yalnız sahibi uyandırır.

## 6. Sıra ve kendine alma

### 6.1 `assignee: "none"`

- `cards` ve `tasks`'ta `assignee: "none"` kimseye verilmemiş olanları verir.
- Pano verilince kartlar panodaki sırayla gelir: önce sütun, sütunun içinde üstten alta. Kişinin sürükleyerek verdiği sıra budur. Öncelik sırayı değiştirmez.
- Pano verilmeden bütün panolara bakarken sıra bugünkü gibi: son tarih, sonra öncelik.

### 6.2 Kendine alma

- `save_card` ya da `save_task` `assignee: "self"` ile (ya da ajanın kendi adıyla) çağrılır ve iş başka bir kişiye ya da ajana verilmişse hiçbir şey yazılmaz. Cevap: `ROA-443 is already given to Claude Code (MAC-MINI) · Kaan: take another one; nothing was written` ve `taken`'da kimin olduğu.
- İş zaten bu ajanınsa ya da kimseye verilmemişse yazılır.
- Ajan bir işi başka birine (kendisi dışında) vermeye devam edebilir. Kişi "ROA-443'ü Mert'ten al" derse ajan önce `assignee: null`, sonra `"self"` yazar.
- `items` ile toplu yazışta biri reddedilirse hiçbiri yazılmaz (bugünkü kural).

### 6.3 Sunucuda sıra

- Sunucuda ajanların dosya yazışları sırayla gider: bir araç okuyup yazana kadar öbür ajanların yazan araçları bekler. Böylece ikinci ajan, birincinin aldığını okur ve reddedilir.
- Sıra bütün dosyalar için tektir: hangi dosyanın yazılacağı ancak aracın içinde bulunuyor, bir yazış milisaniyeler sürüyor. Dosya yazan bütün araçlar sıradadır; `send_message` değil (dosya yazmaz).
- Bekleyiş yalnız bir araç çağrısı kadardır (milisaniyeler). Araç hata verse de sıra açılır.

### 6.4 Bilinen sınırlar

- **Bilgisayarda:** `scrawl-mcp` her istemcide ayrı bir işlemdir. Aynı klasördeki iki ajan aynı anda aynı kartı alabilir; sync sonra sonuncuyu tutar. Help, bir panodan birden çok ajan çalıştırmak için sunucuyu söyler.
- **Uygulamayla aynı anda:** ajan panoyu okuduktan sonra ve yazmadan önce uygulamadan gelen bir değişiklik (milisaniyelik pencere) ajanın yazışıyla kayboluyordu. Ayrı düzeltmede (ROA-427, 13. bölüm, B) sunucu ajanın okuduğu sürümü tutuyor; arada yazılmışsa ikisini sync gibi birleştiriyor (`mergeFile`): pano ve listede iki değişiklik de kalır, notta farklı satırlar.

## 7. Ajanın rehberi

`packages/agent/src/guide.ts`'e "Working from a board" bölümü:

- Sütun türleri durumdur: `backlog` hazır değil; ilk `active` sütun (Todo) hazır, alınmayı bekliyor; sonraki `active` sütun (Doing) üstünde çalışılıyor; `review` bir kişinin bakmasını bekliyor; `done`; `dropped`.
- Sıradaki işi almak: `cards` ile pano, Todo ve `assignee: "none"`; ilkini `save_card` ile `assignee: "self"` ve Doing. Reddedilirse sıradakine geç. Kartı `brief: true` ile oku.
- Bitince ya da takılınca: `comment` ile ne yaptığını, ne kaldığını ve ne istediğini yaz, kişiyi @ ile an; kartı review'a taşı. Kişi söylemedikçe Done'a kendin taşıma.
- Başkası için yazdığın kartın açıklaması `Done when: …` satırıyla biter.
- Çalışırken kendin bulduğun bir iş (gördüğün bir hata): önce açık bir kart var mı bak (`search`, `cards`); yoksa ilk sütuna, kimseye vermeden ekle ve yorumunda söyle.
- "When Scrawl wakes you" bölümüne: kişi kartı geri gönderince uyanırsın; ne istediği gelen yorumda.

Araç açıklamaları: `cards` ve `tasks`'ta `assignee` için `"none"`; `save_card` ve `save_task`'ta `"self"` ile kendine almanın başkasınınkini reddettiği.

## 8. Help: panodan iş alan ajan

`apps/web/src/help/agents-board.md`, başlık **Agents working from a board**; `ai-agents.md` ve `agents-answer.md`'den link. Önem sırasıyla:

1. **Pano:** Backlog, Todo, Doing, Review, Done. Todo hazır olandır; ajan Review'a bırakır.
2. **Kart yazmak:** ne istendiği ve `Done when:` satırı.
3. **Ajanı başlatmak, iki yol:**
   - İşi ajana ver. Answer in Scrawl kurulu ajan hemen uyanır ([Agents that answer in Scrawl](agents-answer)).
   - Ajana düzenli baktır. Claude Code'da hazır komut: `/loop 15m Take the next card in Todo on the Roadmap board that no one has, do it, and leave it in Review with a comment. If there is none, stop.` Düzenli çalışabilen her ajan aynı cümleyle olur.
4. **Ajan dönünce:** Tasks › Waiting on you. Kapatmak için kutu; geri göndermek için yorum yaz ve kartı Doing'e taşı.
5. **Birden çok ajan:** aynı panodan birden çok ajan iş alacaksa space sunucuda olmalı; iki ajan aynı kartı almaz.

Claude Code'un `/loop` ve zamanlanmış görev adımları yazılırken o günkü resmi yardım sayfası okunur.

## 9. Kodda

### 9.1 Core

- `notices.ts`:
  - `Notice.kind`'a `'back'`. `boardNotices` bir kartın review türündeki sütundan backlog ya da active türündeki sütuna geçtiğini görünce, kart bir ajana verilmişse ajana `back` notice'i üretir: `by` taşımanın damgası, `column` gittiği sütun, `said` sahibinin Review'dan sonraki son yorumu. `CHOICE_OF.back = 'assignments'` (ajana zaten bildirim gitmez).
  - Atama bir ajana yapılmışsa ve yapan ajanın sahibi ya da sahibinin bir ajanı değilse, sahibine de `assign` notice'i: `to` sahibi, yeni alan `agent: { id, name }`. Görevlerde de.
  - `noticeWords`: `agent` varsa `${who} gave it to ${agentName} · ${where}`.
- `wake.ts`: `WakeEvent.kind`'a `'back'`; `card.column` alanı; `wakeText`'te geri gönderme metni (4. bölüm).
- `waiting.ts` (yeni, küçük): `waitingOnYou(boards, me, people)`: 3.1'deki kartlar, bırakanı, son yorumu ve bekleme başlangıcıyla, en eski önce. Web'in bilgisayar ve telefon görünümü ve özet bunu kullanır.
- `today-summary.ts`: `waiting` sayısı varsa parça (3.4).

### 9.2 Ajan

- `space.ts` `isAssignee`: `"none"` boş atamaya uyar.
- `cards.ts` ve `tasks.ts`: `assignee: "self"` iken iş başkasındaysa `Refusal` ile `taken`.
- `oneAtATime(fn)` (`server.ts`): süreç içinde tek söz zinciri; araç hata verse de açılır. `writing`'den geçen, dosya yazan her araç bununla sarılır (6.3).
- `guide.ts` ve araç açıklamaları (7. bölüm); `events.ts`'te kind listesine `back`.

### 9.3 Sunucu

- `wake.ts` `noticed`: `back` notice'i de uyandırır; bir yazışta ajan ve iş başına öncelik assign, back, mention. Sahibi denetimi bugünkü gibi (`notice.by.id === ownerOf(notice.to)`).
- `notices.ts` `written`: sahibine giden `assign` (agent'lı) notice'i bugünkü yoldan, üye ve Assignments denetimiyle gider; `tagOf`'a `agent` eklenir ki aynı karttaki kendi atamasıyla çakışmasın.
- Yeni tablo, uç ya da ayar yok.

### 9.4 Web

- `Upcoming.tsx` (bilgisayar) ve `PhoneUpcoming.tsx`: açılıştaki hâlde Waiting on you bölümü; o kartlar günlerden ve No date'ten çıkar; durum çubuğundaki kart sayısı onları da sayar.
- `CardRow`'a isteğe bağlı `said` satırı (yüz, ad, kesilmiş yorum) ve `waited` (sağda süre).
- Özet parçası `today-summary.ts`'ten gelir; tıklanınca bölüme kaydırır.
- Metinler `packages/i18n`'de. Help sayfası ve iki link.

## 10. Güvenlik

- Geri gönderme yalnız sahibinin taşımasıyla uyandırır; ajanın yazdığı hiçbir şey uyandırmaz. Döngü olmaz.
- Arkadaşın verdiği iş sahibine yalnız "ajanına iş verildi" der; kart zaten space'in üyelerine açık. Yeni veri yok.
- Sıra bellektedir, saklanmaz, yalnız bir araç çağrısı sürer.
- Yeni uç, tablo, yetki, ağ isteği ya da saklanan veri yok.

## 11. Testler

- **Core:** `back` notice'i: sahibi Review → Doing taşıyınca bir tane ve yorumuyla; Done'a taşıyınca yok; ajanın kendi taşımasında yok. Arkadaşın atamasında sahibine notice; sahibinin ve sahibinin öbür ajanının atamasında yok. `waitingOnYou`: Review'daki kendi ve ajanının kartları, ajanın verdiği kart, bitmiş ve başkasınınki hariç, sıra. `wakeText` geri gönderme metni. Özet parçası.
- **Ajan:** `assignee: "none"` kartta ve görevde; `"self"` başkasınınkinde ret, kendininkinde ve boşta yazış; `items`'ta ret hiçbirini yazmaz.
- **Sunucu:** aynı karta iki `save_card` `"self"` aynı anda: biri yazar, öbürü `taken`. Sahibinin geri göndermesi bir kez uyandırır, Mert'inki uyandırmaz; arkadaşın ataması sahibine push.
- **E2E:** `c-tasks`: Review'daki kendi ajanının kartı Waiting on you'da, gününde değil; kutu Done'a taşır. `m-phone`: aynısı telefon boyutunda.

## 12. Dilimler

1. **Ajan ve sunucu:** `assignee: "none"`, kendine alma ve sıra, rehber, geri göndermenin uyandırması, arkadaşın verdiği işin bildirimi. Sunucu yayını gerekir.
2. **Tasks ve Help:** Waiting on you (bilgisayar ve telefon), özet parçası, Help sayfası. Web yayını.

## 13. Kararlar (7 Aralık'ta onaylandı)

Hepsi benim önerimdi; kullanıcı sohbette hepsini onayladı.

**Waiting on you**

1. İçinde: Review'daki senin işlerin (sana ya da ajanına verilmiş; kimseye verilmemişse senin ya da ajanının açtığı) ve bir ajanın sana verdiği bitmemiş kartlar, hangi sütunda olursa.
2. Yalnız Tasks'ın açılış hâlinde (Mine, süzme yok, List), Overdue'nun üstünde; boşken yok, katlanmaz.
3. En uzun bekleyen üstte.
4. Satır kart satırı; altında bırakanın adı ve son yorumu, sağda sütun, yer ve bekleme süresi. Kutu Done'a taşır.
5. Buradaki kart gününde ve No date'te ikinci kez görünmez.
6. Özete "4 cards wait on you" parçası; kenar çubuğundaki sayı değişmez.

**Ajan**

7. Geri göndermek uyandırır: yalnız ajanın sahibi Review'dan Backlog, Todo ya da Doing'e taşıyınca. Done ve Dropped uyandırmaz. Ajana sahibinin Review'dan sonraki son yorumu gider.
8. Bir kişi ya da onun ajanı senin ajanına kart veya görev verince sana bildirim; sen ya da kendi ajanların verince yok. Ajan uyanmaz.
9. `assignee: "none"` kartlarda ve görevlerde; panoda panodaki sırayla, öncelik sırayı değiştirmez.
10. Kendine alma kartta ve görevde: başkasındaki işi `"self"` yapmak reddedilir; sunucuda ajanların bir dosyaya yazışları sırayla.
11. Rehber: sütun türleri durum; sıradaki işi alma; Review'a bırak, kişi söylemedikçe Done'a taşıma; "Done when:" satırı; kendi bulduğun iş ilk sütuna, kimseye verilmeden.
12. Help: "Agents working from a board" sayfası, Claude Code için hazır `/loop 15m …` komutu.

**Takip**

13. PLAN 4.8, 4.3 ve 4.12'ye madde; Roadmap'te fazsız tek kart, iki dilim alt görev.

**Dışarıda kalanlar (onaylı)**

- A. Bilgisayardaki ajanlarda kendine alma garanti değil (her biri ayrı işlem); çözümü sunucu, Help söyler.
- B. Sunucuda ajanın okuması ile yazması arasında uygulamadan gelen değişikliğin kaybolması (6.4) bu işte değil; ayrı küçük bir düzeltme.
- C. Kartı ajana verince Chat'teki "Sent to Claude" gibi bir satır yok.

## 14. PLAN'da değişecekler

- 4.8 Ajan: "Panodan iş" maddesi (sıra, kendine alma, rehber, Help).
- 4.3 Görevler: Tasks'ta Waiting on you.
- 4.12 Bildirimler: arkadaşın ajana verdiği iş; geri göndermenin uyandırması (4.8'deki uyandırma maddesine).
- Roadmap: fazsız tek kart, iki dilim alt görev.
