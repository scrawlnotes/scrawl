# Agents panosu

Durum: 7 Aralık 2026'da onaylandı: kararlar (17. bölüm), bu belge ve mockup (`design/agent-board.html`). PLAN 4.8; Roadmap'te ROA-428.

Kaynak: kullanıcı ajan işi için hazır bir pano şablonu istedi ve örnek olarak Chase yazısının altındaki akışı verdi: `ready-for-agent → agent-working → agent-review → merged (or ready-for-human with a note)`. Bunu birebir istemedi; "burada artık insan yok, insan yalnız inceler ve duruma bakar" dedi, Backlog, Todo, Doing, Review, Done ve Dropped'ı bu iş için anlamsız buldu, ready-for-agent'tan önce de bir yer istedi. Piyasadaki ajan panolarına bakıldı (1.4) ve Fable'dan bağımsız bir öneri alındı; ikisi de aynı yere çıktı: insanı çağıran tek sütun, işi üç rolde yürüten ajanlar.

`design/agent-tickets.md` 13. bölümde "ajan şablonu yok" yazıyordu. O benim önerimdi; bu belge onu değiştiriyor. Oradaki her şey (Waiting on you, geri gönderince uyanma, `assignee: "none"`, kendine alma, sunucuda sıra) bu panoda olduğu gibi çalışır.

## 1. Kapsam

### 1.1 Neden

Bugün ajana iş vermek için Software şablonu kullanılıyor. Sütunları insanın işine göre: kartı insan yazar, insan hazır der, ajan yapar, insan her kartı inceler. Ajanların işi yaptığı, insanın yalnız sorulana cevap verdiği bir düzende üç şey eksik:

- İşi hazırlayan ve işi kontrol eden bir ajan yeri yok; her kart insandan geçiyor.
- Projeye özel kurallar (hangi repo, nasıl test edilir, birleştirmeye izin var mı) ajana söylenemiyor; her komuta yazılıyor.
- Ajanı başlatan komutu her seferinde pano adıyla elle yazmak gerekiyor.

### 1.2 Ne değişir

1. **Agents şablonu:** New › Board'da yeni bir şablon. Altı sütun: Inbox, Ready, Working, Checking, Needs you, Done (3. bölüm).
2. **Üç ajan rolü:** planlayan, yapan, kontrol eden. Sütunlarda rol yazar; ajan sütunun adı değişse de yerini bulur (4. bölüm).
3. **Needs you:** insanı çağıran tek sütun. Waiting on you'da yalnız bunlar görünür (5. bölüm).
4. **Ask me first:** riskli bir kart Done yerine Needs you'ya gelir (6. bölüm).
5. **Panonun kuralları:** projeye özel bir not; ajan kartı okurken onu da okur (7. bölüm).
6. **Run agents…:** panonun menüsünde, bu panonun adıyla hazır komutlar (8. bölüm).

### 1.3 Ne yapmaz

- Scrawl ajan çalıştırmaz, birleştirmez, test koşturmaz. Birleştirmeyi ajan, kendi izniyle, senin repoda yapar; kurallar izin verip vermediğini söyler.
- Kart şablonu yok: kartı planlayan ajan yazar, sana tek satır yeter.
- Başarısız iş için sütun yok; ikinci kez kontrolden geçemeyen iş Needs you'ya gelir.
- Vazgeçilen iş için sütun yok; kart silinir, Trash'e gider.
- Ajan durumu için ikinci bir alan (çalışıyor, takıldı) yok: kartın sütunu ve kime verildiği yeter.
- Diğer şablonlar değişmez; Software panosunda ajan bugünkü gibi çalışır.

### 1.4 Başka ürünlerde

7 Aralık'ta bakıldı; kaynaklar sohbette.

- **İnsanı çağıran ayrı bir durum:** Linear'da ajan oturumu `awaitingInput`, Devin'de `waiting_for_user`, `ready-for-agent` projesinde `Needs Human`. İnsan her kartı görmez, sorulanı görür.
- **İnsandan önce ajan bakar:** GitHub Copilot işi önce Copilot code review'dan geçirir.
- **Kuyruğa girmeden önce hazırlık:** Replit'te başlatılmayı bekleyen planlar Drafts sütununda; Factory ve `ready-for-agent` işin "kendi başına anlaşılır", "tam yazılmış" olmasını ister.
- **Başarısızlık sütun değil:** Vibe Kanban başarısız denemeyi de In Review'a koyar; iptal edilen gizli bir sütundadır.
- **Bitti, birleşti demek:** çoğunda Done, PR'ın birleşmesidir.

## 2. Kullanıcı gözüyle

Örnek: Scrawl space'inde "Website" adlı Agents panosu (WEB), Kaan'ın iki ajanı: Claude Code (MAC-MINI) ve Claude Code (KAAN-PC).

### 2.1 Kurmak

1. Kaan New › Board'da **Agents**'ı seçer, adı Website.
2. Website panosu ve yanında `Website rules.md` notu açılır. Kaan notta repo adını, test komutunu yazar; birleştirmeye izin satırını bırakır.
3. Panonun **Board…** menüsünde **Run agents…**: iki yol çıkar. Kaan **A team**'i seçer, üç komutu kopyalayıp Mac mini'de üç Claude Code oturumuna yapıştırır.

### 2.2 İş girer

1. Kaan Inbox'a tek satır yazar: "Fiyat sayfasına yıllık ödeme seçeneği".
2. Planlayan ajan kartı kendine alır; açıklamaya What, Where ve Done when'i yazar; iş büyükse iki karta böler; kartları kimseye vermeden Ready'ye taşır.
3. Anlamadığı bir şey varsa tek soruyla Needs you'ya taşır: "Yıllık indirim %15 mi %20 mi? Önerim %20, rakiplerde bu." Kart Kaan'ın Waiting on you'suna girer.

### 2.3 İş yapılır ve kontrol edilir

1. Yapan ajan Ready'nin en üstündeki kartı kendine alıp Working'e taşır.
2. Bitince yorum yazar: ne değişti, PR linki, nasıl denedi. Kartı Checking'e taşır, kendisinde kalır.
3. Kontrol eden ajan Checking'deki kartı alır; bu oturum hiç yapmadığı için kendi işine bakmaz. Testi koşturur, Done when'le karşılaştırır, kanıtı yazar.
   - Tamam: PR'ı birleştirir, kartı Done'a taşır.
   - Eksik: neyin düzeltileceğini yazar, kartı Ready'ye, yapan ajana geri verir.
   - İkinci kez eksik: Needs you.

### 2.4 Kaan cevap verir

1. Waiting on you'da kartı görür, yorumda "%20" yazar, kartı geldiği sütuna (Inbox) geri sürükler.
2. Kart ajana verili olduğu için ajan uyanır ya da sıradaki turunda kendisine geri geleni önce alır.

### 2.5 Tek ajanla

Kaan **One agent** komutunu tek Claude Code oturumuna yapıştırır. Ajan her turda önce kontrol, sonra yapma, sonra planlama işine bakar. Kendi yaptığını kontrol ettiğinde kartta bunu söyler.

## 3. Pano

| Sütun | Türü | Rolü | Kim alır | Nereye gider |
|---|---|---|---|---|
| **Inbox** | backlog | `plan` | Planlayan ajan | Ready; soru varsa Needs you |
| **Ready** | active | `build` | Yapan ajan | Working |
| **Working** | active | `working` | (yapan ajanda) | Checking; takılırsa Needs you |
| **Checking** | active | `check` | Kontrol eden ajan | Done; eksikse Ready; ikinci kez eksikse Needs you |
| **Needs you** | review | — | Sen | Geldiği sütun, ya da Done |
| **Done** | done | — | — | — |

- Yeni kart Inbox'a düşer (ilk sütun). Tam yazdığın bir kartı doğrudan Ready'ye sürükleyebilirsin.
- Fazlar kapalı. Görünüm Board.
- Sütunların adı, sırası değiştirilebilir; rol sütunda kalır. Bir role ikinci sütun eklenmez: rolü yalnız şablonun sütunları taşır; sonradan eklenen sütunun rolü yoktur.
- Panonun başlığındaki sayı Needs you'yu sayar (bugünkü gibi review türü); rolleri olan panoda `2 need you` yazar, öbür panolarda bugünkü gibi `2 to review`.
- Rol panoda görünmez; hangi ajanın nereden aldığını Run agents… penceresi yazar.

## 4. Roller

### 4.1 Alma sırası

Her rol kendi sütununa bakar: önce ona geri verilen kartlar (Needs you'dan ya da kontrolden dönen), sonra kimseye verilmemişler, panonun sırasıyla. Kartı `assignee: "self"` ile alır; başkası almışsa sıradakine geçer (`design/agent-tickets.md` 6).

### 4.2 Rolü ayıran komut, kimlik değil

Scrawl'da ajanın kimliği istemci ve bilgisayardır: Mac mini'deki üç Claude Code oturumu tek ajandır, Claude Code (MAC-MINI). Bu yüzden "kendi işini kontrol etmez" kimlikle değil oturumla sağlanır: ekipte kontrol eden oturum hiç yapmaz. Kartlar panoda aynı yüzle görünür; kimin hangi rolde çalıştığını yorumlar söyler ("Checked: …", "Built: …").

İstersen kontrolü başka bir ajana verirsin (başka bilgisayar ya da başka istemci); o zaman yüzler de ayrılır. Şablon bunu istemez.

### 4.3 Planlayan (`plan`)

- Inbox'tan kartı alır, açıklamayı üç başlıkla yazar: **What**, **Where** (repo, klasör ya da not), **Done when**.
- Bir günden büyük işi kartlara böler; aynısı varsa yinelenen kartı Trash'e gönderir, öbürüne yorum yazar.
- Hazır kartı kimseye vermeden Ready'ye taşır.

### 4.4 Yapan (`build`, `working`)

- Ready'den alır, Working'e taşır. Tek seferde bir kart.
- Bitince yorum: ne değişti, link, nasıl denedi. Kartı Checking'e taşır, kendisinde kalır.

### 4.5 Kontrol eden (`check`)

- Checking'den alır. Ekipte bu oturum hiç yapmadığı için kendi işini kontrol etmez (4.2).
- Kanıt ister: testin çıktısı, değişen dosyalar, Done when'in her maddesi.
- Tamam: kuralların dediğini yapar (birleştirir), Done'a taşır. Kartta **Ask me first** işaretliyse Done yerine Needs you.
- Eksik: neyin düzeltileceğini yazar, kartı Ready'ye taşır, yapana verir.
- Kart daha önce kontrolden dönmüşse (etkinlikte Checking'den Ready'ye bir taşıma var) ve yine eksikse: Needs you.

### 4.6 Takılan iş

Working'de kurallardaki süreden (varsayılan 2 saat) uzun süre değişmeyen kartı kontrol eden ajan yorumla Ready'ye geri koyar, kimseye vermeden.

### 4.7 Tek ajan

Komutu "hepsini yap" diyen ajan sırayla kontrol, yapma, planlama işine bakar. Kendi yaptığını kontrol edebilir; kartta söyler.

### 4.8 Kişiye kart verilmez

Agents panosunda ajan kartı kişiye vermez; kişiyi Needs you çağırır. Böylece Waiting on you'ya bu panodan yalnız Needs you'daki kartlar girer (`design/agent-tickets.md` 3.1: bir ajanın kişiye verdiği kart her sütunda girerdi).

## 5. Needs you

- Ajan kartı tek soruyla taşır: soru, seçenekler, kendi önerisi; yorumda kişiyi @ ile anar. Kart ajanda kalır.
- Kart Tasks › Waiting on you'ya girer (review türü; `design/agent-tickets.md` 3). Başka sütun girmez: Inbox'tan Checking'e kadar her şey ajan işidir.
- Sen yorumla cevap verir, kartı geldiği sütuna sürüklersin. Ajanı uyandıran bugünkü kural: sahibi, ajanına verili kartı review türünden backlog ya da active türüne taşıyınca (`design/agent-tickets.md` 4). Answer in Scrawl kurulu değilse ajan sıradaki turunda ona geri verileni önce alır (4.1).
- İşi bitmiş say: Done'a sürükle. Vazgeç: sil.

## 6. Ask me first

- Panonun bir alanı: işaret kutusu, anahtarı `ask_first`, adı **Ask me first**. İşaretliyken kartın yüzünde adıyla küçük bir etiket olur; işaretsizken yüzde yoktur. (Bugün yüzdeki bir işaret kutusu `Yes`/`No` yazar; bu her pano için düzelir.)
- Kontrol eden ajan bu kartı Done'a değil, "geçti" yorumuyla Needs you'ya taşır. Sen Done'a sürüklersin.
- Planlayan ajan kuralların söylediği işlerde (örneğin ödeme, veritabanı) kutuyu kendisi işaretler.

## 7. Panonun kuralları

- Şablon panonun yanında bir not açar: `<Pano adı> rules.md`. Panoda `rules` alanı onun yolunu tutar.
- Ajan kuralları üç yerden okur: `cards` panonun başında `rules` yolunu verir; kartın `brief`'i kuralların metnini içerir (faz notu gibi); rehber "önce kuralları oku" der.
- Not taşınır ya da adı değişirse pano izler (`rebaseBoard`, kart ve faz notları gibi).
- Board… menüsünde ve telefonda panonun ··· menüsünde **Rules** notu açar.

Notun ilk hâli (İngilizce, uygulamadaki öbür şablon metinleri gibi):

```markdown
# Rules for agents on Website

Agents do the work on this board; a person answers what they ask in Needs you. Change anything below to fit this project.

## This project

- Repository: (the repository or folder agents work in)
- How to test: (the command that must pass)
- When a check passes: merge the pull request. (Write "leave the pull request open" to merge yourself.)
- Ask me first for: (work a person must approve before Done, such as payments or the database)
- Leave alone: (files, folders or services agents must not touch)

## How the board runs

- Inbox: write What, Where and Done when; split work bigger than a day; move it to Ready, given to no one.
- Ready → Working → Checking: one card at a time; when done, comment what changed, the link and how you tested it.
- Checking: never your own work; quote the evidence. Pass: do what this note says, then Done. Fail: what to fix, back to Ready, to whoever built it. Failed twice: Needs you.
- Needs you: one question, the options and what you would do.
- A card in Working with no change for 2 hours goes back to Ready.
```

## 8. Run agents…

- Bilgisayarda, panonun **Board…** menüsünde; yalnız rolleri olan panoda. Telefonda yok: komut bilgisayardaki Claude Code'a yapıştırılır.
- Ortada bir pencere, iki seçenek: **One agent** ve **A team** (açılışta A team). Komutlarda panonun ve sütunların o anki adları yazar.
- A team'de her rolün adı ve nereden alıp nereye taşıdığı: Planner (Inbox → Ready), Builder (Ready → Checking), Checker (Checking → Done); altında komutu. Üstte tek cümle: kontrol eden oturum hiç yapmaz.

One agent:

```
/loop 15m Run the Website board as its rules say: check a card in Checking, else build the next card in Ready, else plan the next card in Inbox. You are its only agent: you may check your own work, and say so. If there is nothing, stop.
```

A team, her rol ayrı bir oturumda:

```
/loop 30m Plan the next card in Inbox on the Website board, as its rules say. If there is none, stop.
/loop 15m Build the next card in Ready on the Website board, as its rules say. If there is none, stop.
/loop 15m Check the next card in Checking on the Website board, as its rules say. If there is none, stop.
```

- Her komutun yanında Copy. Altında: "Paste into Claude Code on a computer. It runs while that session is open, for up to 30 days. Any agent that runs on a schedule can take the same words." ve Help linki.
- Claude Code'un `/loop` ayrıntıları yazılırken o günkü resmi sayfa okunur.

## 9. Şablonu kurmak

- New › Board › Template'te beşinci seçenek: **Agents**, açıklaması `Inbox, Ready, Working, Checking, Needs you, Done · agents do the work, you answer what they ask`. Bilgisayarda ve telefonda.
- Bilgisayarda seçenekler iki sütunlu; beşincisi iki sütunu kaplar. Agents seçiliyken alttaki satır: `Columns, phases and fields can be changed later. Its agents' rules go in a note beside it: Website rules.`
- Bilgisayarda Create panoyu ve yanındaki sekmede kural notunu açar, not önde: boş yerleri önce doldurulsun. Telefonda pano açılır; not Rules ile.
- Başlangıç sayfasındaki pano önerileri değişmez.
- Ajan da kurar: `create` aracında `kind: "board"`, `template: "agents"`; not da açılır, sonuç ikisinin yolunu verir.

## 10. Ajanın rehberi

`packages/agent/src/guide.ts`'e "Agents boards" bölümü, "Working from a board"un ardına:

- Sütunlarında rol olan pano ajanlarla yürür. Önce panonun kurallarını oku (`rules`).
- Rolün komutunda yazar; yazmıyorsa sırayla kontrol, yapma, planlama.
- Alma sırası, roller, Needs you ve takılan iş 4. ve 5. bölümdeki gibi, kısa.
- Kartı kişiye verme; kişiyi Needs you çağırır (4.8).
- Ekipte rolün komutta yazar; başka rolün işini yapma.
- Sütunu rolüyle de verebilirsin: `save_card` `column: "check"`.

## 11. Help

`apps/web/src/help/agents-board.md` bu şablona göre yeniden yazılır, önem sırasıyla:

1. Agents panosu ve altı sütun; insanı çağıran tek yer Needs you.
2. Kuralları yazmak.
3. Run agents…: tek ajan ya da ekip.
4. Needs you'ya cevap vermek; Ask me first.
5. Software panosunda tek ajanla çalışmak (bugünkü sayfanın özü, kısa).

## 12. Kodda

### 12.1 Core

- `board.ts`:
  - `Template`'e `'agents'`; `AGENTS` sütunları rolleriyle; `phasesOn: false`.
  - `Column`'a `role?: 'plan' | 'build' | 'working' | 'check'`; `parseBoard` ve `serializeBoard` taşır; bilinmeyen değer atılır.
  - `Board`'a `rules?: string` (notun yolu).
  - Şablonun alanı: `{ key: 'ask_first', label: 'Ask me first', type: 'checkbox' }`, `face: ['ask_first']`.
  - `columnOfRole(board, role)`.
- `vault.ts` `createBoard`: `agents` şablonunda `<ad> rules.md` notunu da yazar (`freePath`), panonun `rules`'una koyar.
- `spaces.ts` `rebaseBoard`: `rules`'u da taşır.
- Kuralların ilk metni i18n'de, pano adıyla doldurulur.

### 12.2 Ajan

- `cards.ts`: `boardOut` sütunların `role`'ünü ve panonun `rules`'unu verir; `briefOf` kuralların metnini `## Rules` başlığıyla ekler; sütunu rolüyle bulmak (`column: "check"`).
- `write.ts`: `BOARD_TEMPLATES`'e `agents`; `create` notun yolunu da döndürür.
- `guide.ts`: 10. bölüm.
- Yeni araç yok.

### 12.3 Sunucu

Değişiklik yok; ajan kodu sunucuda olduğu için sunucu yayını gerekir.

### 12.4 Web

- `dialogs.tsx` `TEMPLATES`'e Agents, iki sütunu kaplar, alttaki satır; telefonda aynı liste (`PhoneCreate.tsx`).
- `Board.tsx` `boardMenu`: rolleri olan panoda **Rules** ve **Run agents…**; telefon menüsünde **Rules**.
- Başlıktaki sayı: rolleri olan panoda `N need you`.
- Kartın yüzü: işaretli kutu adıyla etiket, işaretsiz yok (bilgisayar ve telefon).
- Yeni `RunAgentsDialog`: iki seçenek, komutlar, Copy (bugünkü kopyalama düğmesi), Help linki.
- i18n: şablon adı ve metni, menü öğeleri, pencere metinleri, kuralların ilk metni.

## 13. Güvenlik

- Kural notu space'teki herkesin yazabildiği bir nottur: space'ten biri kuralları değiştirerek senin ajanına iş yaptırabilir. Rehber: kurallar panonun işini anlatır, kişinin kendi söylediğinin ve ajanın kendi sınırlarının üstüne çıkmaz. Notun geçmişi kimin neyi değiştirdiğini gösterir.
- Birleştirme ajanın kendi yetkisiyle olur; Scrawl repo'ya dokunmaz, anahtar tutmaz.
- Yeni uç, tablo ya da izin yok.

## 14. Testler

- core: `newBoard('agents')` sütunlar, roller, alan, `phasesOn`; `parseBoard`/`serializeBoard` rolü taşır, bozuk rolü atar; `createBoard` notu yazar ve `rules`'u koyar; `rebaseBoard` `rules`'u taşır.
- ajan: `cards` başında roller ve `rules`; `brief` kuralların metnini içerir; `save_card` `column: "check"`; `create` `template: "agents"`.
- e2e (bilgisayar ve telefon): New › Board › Agents altı sütunla açılır, Rules notu açar; bilgisayarda Run agents… pano adıyla komutları gösterir, Copy kopyalar.
- Help testi.

## 15. Dilimler

1. **Core, ajan ve sunucu:** şablon, roller, kural notu, Ask me first, `cards`/`brief`, `create`, rehber. Sunucu yayını.
2. **Web:** şablon seçimi, Rules ve Run agents…, Help. Web yayını.

## 16. PLAN ve Roadmap

- PLAN 4.8 Ajan: "Agents panosu" maddesi.
- Roadmap: fazsız ROA-428, iki dilim alt görev.

## 17. Kararlar (7 Aralık'ta onaylandı)

Hepsi benim önerimdi; kullanıcı sohbette "Hepsi onaylı" dedi. Fable'ın bağımsız önerisi de aynı yere çıktı (tek bekleme sütunu, üç rol); Ask me first ve takılan işin geri konması ondan.

1. Sütunlar: Inbox, Ready, Working, Checking, Needs you, Done; sade İngilizce ad; Backlog, Todo, Doing, Review ve Dropped yok; vazgeçilen kart silinir.
2. Üç ajan rolü: planlayan, yapan, kontrol eden. Kendi işini kontrol etmez; ikinci kez eksik Needs you'ya; Working'de uzun süre değişmeyen kart Ready'ye döner.
3. Seni çağıran tek yer Needs you: tek soru, seçenekler, öneri; cevap yorum ve geri sürüklemek, ajan uyanır.
4. Done'a kontrol eden ajan birleştirip taşır; Ask me first işaretli kart Needs you'ya gelir.
5. Tek ajan ya da ekip: iki yolun komutu hazır.
6. Şablonla gelenler: panonun kuralları notu ve Run agents…; kart şablonu yok.
7. Yeri: New › Board'da Agents, bilgisayarda ve telefonda; ajan `create` ile de kurar.

Bu belgede eklenen ayrıntılar (hepsi benim önerim; kullanıcı belgeyi ve mockup'ı 7 Aralık'ta "Onaylı" ile onayladı):

1. Rol adları `plan`, `build`, `working`, `check`; rol panoda görünmez.
2. Rolü ayıran komut, kimlik değil: aynı bilgisayardaki oturumlar tek ajandır (4.2).
3. Ajan kartı kişiye vermez (4.8).
4. Not adı `<Pano> rules.md`; Rules Board… menüsünde ve telefonda.
5. Run agents… yalnız bilgisayarda, açılışta A team; komutların metni 8. bölümde.
6. Başlıkta `N need you`.
7. Ask me first yüzde etiket; yüzdeki işaret kutusu her panoda `Yes` yerine adıyla.
8. Takılan iş için varsayılan 2 saat.
