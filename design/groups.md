# Gruplar (taslak)

Durum: 10 Aralık 2026, taslak; **sonraya bırakıldı.** Kullanıcı "neden lazım" diye sordu. Cevap: küçük ekipte isimleri yazmak sorun değil, grubun getirisi kalabalık ekipte; dosya yetkisi (26) de kişilerle yapılabiliyor, yetki listesi sonra grup alacak biçimde yazıldı. Kullanıcı sonraya bıraktı; PLAN'da Sonraya kalanlarda. Aşağıdaki kararların hiçbiri onaylanmadı (11. bölüm). Geri gelince önce bu kararlar sorulur, sonra mockup çizilir.

## 1. Kapsam

Sunucudaki paylaşılan bir space'te bir grup, bir kez kurulan bir kişi listesidir: Testers, Developers, Finance. Kişi girip çıktıkça grubun kullanıldığı her yer kendiliğinden güncel kalır; kimse listeleri tek tek düzeltmez.

Çözdüğü işler:

- Kart yorumunda, kartın ve görevin açıklamasında ya da Chat'te **@Testers** gruptaki herkese haber verir.
- Kolonun **Notify others…** listesinde kişi yerine grup seçilir. Test kolonuna eklenen Testers, gruba sonradan giren kişiye de haber verir.
- Dosya ve klasör yetkisinde (26) kişi yerine grup seçilir: Finance klasörünü Finance grubu görür.

Neden gerekir: bugün aynı kişi listesi her kolonda, her mention'da ve 26'dan sonra her kısıtta ayrı ayrı yazılır; biri ekibe girince ya da çıkınca hepsi elle düzeltilir, unutulan yer sessizce yanlış kalır.

Yalnız sunucudaki paylaşılan space'lerde. Kişisel space'te başka kimse yoktur; OneDrive'daki bir space'te hesap ve üyelik yoktur.

Piyasada (yardım sayfalarından, 10 Aralık):

- **Microsoft Teams, tags:** bir takımın içindedir. @tag kişilerine haber verir, üstüne gelince kimler olduğu görünür. Varsayılanda takımın owner'ları ve üyeleri yönetir; yönetici yalnız owner'lara kısabilir (learn.microsoft.com/microsoftteams/manage-tags).
- **Slack, user groups:** workspace'in tamamındadır. Adı, handle'ı, amacı ve varsayılan kanalları vardır. Varsayılanda workspace'in owner ve admin'leri kurar, üyelere açılabilir. Silinmez, kapatılır (slack.com/help/articles/212906697).
- **Notion, groups:** workspace'in tamamındadır. Sayfa paylaşımında, teamspace'lerde ve mention'da kullanılır. Owner'lar ve membership admin'leri kurar, üyelere açılabilir (notion.com/help/create-and-manage-groups).

Scrawl'da space bir ekibin ya da işin yeridir, Teams'teki takıma karşılık gelir. Grup da Teams'teki tag gibi space'in içinde durur.

## 2. Kurallar

### 2.1 Grup nedir

- Bir space'in grubudur. Başka bir space'te görünmez, kullanılmaz.
- Tek alanı adıdır: "Testers". Mention'da adıyla yazılır: "@Testers". Space'in içinde ad tektir, büyük-küçük harfe bakılmaz. Handle, açıklama ya da varsayılan oda yoktur.
- Üyeleri space'in kişileridir. Ajan gruba girmez. Space'ten çıkarılan kişi onun bütün gruplarından da çıkar.
- Space'teki herkes grupları ve kimlerin içinde olduğunu görür.

### 2.2 Kim yönetir

- Grubu space'in Manager'ları kurar, adını değiştirir, kişi ekler, kişi çıkarır ve siler. Sunucunun Owner'ı ve Admin'leri her space'i yönetebildiği için onlar da yapar (`spaces.ts`, `manages`).
- Neden Manager: 26'da grup dosya yetkisi verir. Herkes düzenleyebilseydi herkes kendini Finance grubuna ekleyip kısıtlı dosyaları görürdü.
- Gruba eklenen ya da çıkarılan kişiye bildirim gitmez.

### 2.3 Nerede kullanılır

- **Kartta ve görevde:** kart yorumunda, kartın ve görevin açıklamasında @Testers, bugün @Mert'in haber verdiği yerlerde. Gruptaki herkese, yazan hariç, mention bildirimi gider. Aynı yerde hem @Mert hem @Testers varsa Mert bir kez duyar. Bildirimi Settings › Notify me about'taki mention seçimine uyar.
- **Chat'te:** room'da @Testers, gruptakilerden o konuşmayı duyanlara gider; bugün @Mert'te olduğu gibi katılmadığı bir public room'dan haber almaz. Direct message'larda grup yoktur, çünkü onlar space'in değil sunucunundur.
- **Kolonun Notify others…'ı:** arama grupları da bulur. Grup gönderim anında açılır: gruba sonradan giren de haber alır, çıkan almaz.
- **Mentions görünümü:** @Testers, gruptaki herkesin Mentions'ında görünür; yalnız kişi gruba girdikten sonra yazılmışsa. Yeni giren eski mention'ların yığınını almaz.
- **Mention'ın kendisi:** @Testers'ın üstüne gelince (telefonda dokununca) gruptakiler görünür, Teams'teki gibi.
- **Dosya ve klasör yetkisi (26):** Access penceresinde grup seçilir (8. bölüm).

### 2.4 Grubu silmek

- Eski mention'lar düz yazı "@Testers" kalır, linki ve bildirimi yoktur.
- Kolonların bildirim listelerinden düşer. Delete penceresi grubun hangi kolonlarda kullanıldığını adıyla söyler: "Testers tells of cards in Test on Roadmap. It stops."
- 26'dan sonra: grubun yetki verdiği her yerde onun o anki kişileri tek tek yazılır; silmek kimseye erişim kaybettirmez (8. bölüm).

## 3. Ekranda

Mockup kararlardan sonra çizilir (`design/mockups.html`, yeni Gruplar bölümü).

### 3.1 Space'in sayfası

- **Nerede:** Settings › Spaces'te space'in sayfasında, People'ın altında **Groups**. Telefonda space'in sayfasında aynı bölüm.
- **Satır:** grubun adı, ilk birkaç kişinin yüzü ve sayısı ("Testers · 3 people").
- **Manager'a:** başlıkta **New group…**, satırın menüsünde **Edit…** ve **Delete**. Manager olmayan satıra tıklayınca gruptakileri görür, düzenleyemez.
- **Grup penceresi:** Name ve People. People, Notify others…'taki gibi adla aranır (space yüz kişilik olabilir), seçilenler kutunun altında, her biri × ile. Cancel ve Create (düzenlerken Save). Telefonda aynısı bir sheet'te.

### 3.2 @ listesi

- Gruplar kişilerle aynı listede, adın bir kelimesi yazılanla başlıyorsa görünür. Satırında iki kişilik simge ve sayısı: "Testers · 3 people".
- Seçilince metne "@Testers" girer.

### 3.3 Notify others…

- Arama grupları da bulur. Listede grup satırı "Testers · 3 people", × ile.

## 4. Sunucu

### 4.1 Tablolar (yeni göç)

```sql
groups        (id TEXT PRIMARY KEY,           -- uuid
               space_id TEXT,
               name TEXT,
               created_by TEXT, created_at INTEGER,
               UNIQUE (space_id, name COLLATE NOCASE))

group_members (group_id TEXT, account_id TEXT,
               added_by TEXT, added_at INTEGER, -- Mentions görünümü buna bakar (2.3)
               PRIMARY KEY (group_id, account_id))
```

Üyelik sunucuda bir tablodur, `people.json` gibi sync olan bir dosya değildir. Sync olan bir dosya olsaydı her istemci ve ajan kendini bir gruba yazabilirdi; 26'da bu bir yetki açığı olurdu.

### 4.2 İstekler

| İstek | Ne yapar |
|---|---|
| `GET /spaces/:id/groups` | Space'in grupları: `[{ id, name, people: [{ id, at }], by, at }]`. Space'teki herkes |
| `POST /spaces/:id/groups` `{ name, people }` | Grup kurar. Yalnız yönetenler (`manages`); başkası 403 `not-allowed` |
| `PATCH /spaces/:id/groups/:group` `{ name?, add?, remove? }` | Adını değiştirir, kişi ekler ya da çıkarır |
| `DELETE /spaces/:id/groups/:group` | Grubu siler |

- Ad boşsa 400 `bad-name`, space'te varsa 409 `name-taken`. Eklenen kişi space'in üyesi değilse 400 `not-member`.
- Kişisel space'te hepsi 403 `personal`.
- Bir değişiklik olunca space'tekilere canlı kanaldan `{ type: 'groups', space }` gider; uygulama grupları yeniden okur.
- Space'ten çıkarılan kişinin `group_members` satırları silinir. Space silinince (`spaces.ts`, `drop`) grupları da silinir.
- `GET /server` yeni `groups: true` alanını verir; Groups yalnız bunu söyleyen sunucularda görünür.

### 4.3 Mention

- Bugün kişi `[@Mert Kaya](scrawl:person/<id>)`, oda `[@room](scrawl:room)` olarak yazılıyor. Grup `[@Testers](scrawl:group/<id>)` olur.
- **Kart ve görev** (`notices.ts`): pano ya da liste yazılınca önceki ve sonraki mention'lar karşılaştırılır; yeni bir grup mention'ı gruptakilere açılır. Yazan, space'te olmayan ve mention'ı kapatan hariç tutulur, aynı kişi tek bildirim alır. Push metni: "Kaan Arslan mentioned @Testers on SCR-12".
- **Chat** (`chat.ts`, `mentionsIn`): grup linki, gruptakilerden konuşmanın dinleyicilerine (`listeners`) açılır ve `mentions` tablosuna kişi kişi yazılır. Gerisi bugünkü gibi.

### 4.4 Kolon bildirimi

- Kolonun `notify` listesi pano dosyasında `PersonRef[]` olarak duruyor. Grup aynı listede `{ id: 'group:<id>', name: 'Testers' }` olarak yazılır. Eski uygulamalar id'si olan satırı olduğu gibi tutar (`readPersonRef`), panoyu yazınca grubu düşürmez.
- Sunucu kart kolona gelince `group:` satırlarını o anki gruptakilere açar.

### 4.5 Ajan

- `spaces` her space'in gruplarını adları ve kişileriyle verir.
- `withMentions` "@Testers"ı grup linkine çevirir; kolon bildiriminin `notify`'ı grubu adıyla alır.
- Ajan grup kurmaz, düzenlemez; bunun için bir aracı yoktur.
- Ajan gruba girmediği için @Testers ajan uyandırmaz.

## 5. Uygulama ve core

- **Gruplar cihazda:** uygulama space'in üyeleriyle birlikte gruplarını da alır ve cihazda saklar; çevrimdışıyken son hali kullanılır.
- **Mention'lar** (core `mentions.ts`): bir kişinin mention'larını sayarken grup linkleri de okunur. Bir grup mention'ı, kişi o gruptaysa ve mention kişi gruba girdikten (`added_at`) sonra yazılmışsa sayılır.
- **@ listesi** (`mentionChoices.ts`): `groupChoices` kişilerin yanında grupları da verir.
- **Mention'ı çizmek:** grup linki kişi mention'ı gibi çizilir, üstüne gelince gruptakiler görünür. Silinmiş bir grubun linki düz yazı olur.

## 6. Güvenlik

- Grup kurmak, değiştirmek ve silmek yalnız yönetenlerin işidir; sunucu her istekte `manages`'e bakar.
- Gruba yalnız space'in üyeleri eklenir. Bildirim gönderirken de space'te olmayanlar atlanır.
- Space'teki herkes grupları ve gruptakileri görür. Bunlar zaten space'in People listesindeki kişilerdir.
- Grup id'leri uuid'dir. Başka bir space'in grubunu anan bir link hiçbir şeye açılmaz, çünkü sunucu grubu yazının space'inde arar.

## 7. Testler

### 7.1 Sunucu

- Yetki: Member grup kuramaz, değiştiremez, silemez (403); space Manager'ı, Owner ve Admin yapar; kişisel space'te 403.
- Ad: boş ad 400, aynı ad (büyük-küçük harf farkıyla da) 409.
- Üyelik: space'te olmayan eklenemez; space'ten çıkarılan bütün gruplarından çıkar; space silinince grupları gider.
- Canlı kanal: değişiklik space'tekilere `groups` olarak gider, başkasına gitmez.
- Kart ve görev: grup mention'ı gruptaki herkese bir kez gider; yazana, space'te olmayana ve mention'ı kapatana gitmez; @Mert ve @Testers birlikte olunca Mert bir kez duyar.
- Chat: private room'da yalnız odadakilere gider; katılmadığı public room'dan gitmez; direct message'da grup linki bir şey yapmaz.
- Kolon: Test kolonundaki Testers, gruba sonradan girene haber verir, çıkana vermez.

### 7.2 Core, uygulama ve ajan

- Core: Mentions grup mention'ını gruptakilere sayar, gruba girmeden önce yazılanı saymaz; silinmiş grubun linki sayılmaz.
- @ listesi: gruplar adın kelime başıyla bulunur, satırda kişi sayısı.
- Pano: eski biçimdeki bir pano okunup yazılınca `group:` satırı kalır.
- Ajan: `spaces` grupları verir; "@Testers" grup linki olur; `notify` grubu adıyla alır.

### 7.3 Elle (bitti ölçütü)

İki hesapla masaüstünde ve web'de: Testers kuruluyor; @Testers gruptakilere bildirim gönderiyor; Test kolonuna eklenen Testers, gruba sonradan giren kişiye de bildirim veriyor (PLAN'daki eski 31. aşama satırından).

## 8. Dosya yetkisiyle

Dosya yetkisi (26) gruplardan önce yapılıyor; gruplar gelince yetkiye bunlar eklenir:

- Yetki listesi kişi ya da grup tutar (`access_grants`, `design/permissions.md` 4.1).
- Birini gruptan çıkarmak, grubun yetki verdiği şeyleri onun cihazlarından siler. Grup penceresi bunu Access penceresi gibi söyler: Loses access ve "Mert Kaya will no longer see Finance. It is deleted from their devices, with anything not sent yet."
- Bir Manager kendini yetki veren bir gruba eklerse, o kısıtların listesindekilere haber gider; Owner ve Admin'in kendini eklemesiyle aynı (`design/permissions.md` 2.7).
- Silinen bir grubun yetki verdiği her yerde onun o anki kişileri tek tek yazılır.

## 9. Dilimler

1. **Sunucu ve core:** tablolar, istekler, canlı kanal, kart, görev ve Chat'te grup mention'ı, kolon bildirimi, Mentions'ın grup kuralı.
2. **Uygulama:** space'in sayfasında Groups ve grup penceresi (masaüstü ve telefon), @ listesi, mention'ın çizilmesi, Notify others…, Mentions görünümü. Önce mockup.
3. **Ajan ve Help.**

Sunucu, web ve masaüstü birlikte yayınlanır.

## 10. Bu işte olmayanlar

Her biri onay bekliyor (11. bölüm, 7. karar):

- Kartı ya da görevi bir gruba atamak: atama tek kişiyedir, "kimin işi" sorusu belirsizleşir.
- Grupla direct message açmak: direct message'lar space'in değil sunucunundur.
- Toplantıya grubu davet etmek: davet penceresi kişileri tek tek alıyor. Sonra eklenebilir, o anki kişileri listeye koyar.
- Ajanın grup kurup düzenlemesi: araç sayısı az kalsın; 26'da kendine yetki açabilirdi.
- Gruba eklenene ya da çıkarılana bildirim.

## 11. Onaya sunulan kararlar

1. Grup space'in içindedir, sunucunun değil (Teams'teki tag gibi).
2. Tek alanı adıdır; "@Testers" adıyla yazılır, handle yok.
3. Üyeleri yalnız space'in kişileridir; ajan girmez.
4. Grubu space Manager'ları (ve Owner, Admin) yönetir; Member görür ama düzenleyemez.
5. Kart, görev, Chat room'u ve Notify others…'ta kullanılır; Chat'te konuşmayı duyan gruptakilere gider.
6. Yeni giren, kendisinden önce yazılmış @Testers'ı Mentions'ında görmez.
7. 10. bölümdekiler bu işte yok.
8. Silinen grup: mention'lar düz yazı kalır, kolon listelerinden düşer, Delete penceresi nerede kullanıldığını söyler.
