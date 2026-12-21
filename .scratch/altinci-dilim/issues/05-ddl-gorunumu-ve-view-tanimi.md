# 05: DDL görünümü (view ve materialized view tanımıyla)

Spec: [DDL görünümü (hikâyeler)](../spec.md#ddl-görünümü), [Menü](../spec.md#menü), [DDL üretimi](../spec.md#ddl-üretimi-core-saf), [Sunucu](../spec.md#sunucu), [Arayüz](../spec.md#arayüz), [Testing Decisions](../spec.md#testing-decisions)

**What to build:** Bir görünüme ya da materialized view'a sağ tıklayıp "DDL'i göster" deyince (ya da satırdayken Shift+F10 / bağlam menüsü tuşuyla) DDL görünümü açılır: başlıkta nesne türü ve `şema.ad`, yanında hedef ve ortam rozeti; salt okunur, SQL renklendirmeli editörde `CREATE OR REPLACE VIEW şema.ad AS …` ya da `CREATE MATERIALIZED VIEW şema.ad AS …` ve açıklaması (`COMMENT ON`). Adlar şema nitelikli gelir. "Kopyala" panoya yazar ve durum çubuğunda geri bildirim verir; "Yeni konsolda aç" metni nesnenin hedefinde yeni konsol sekmesinde açar, aktif sekmenin hedefi değişmez. Okunurken yükleniyor göstergesi, Postgres hatasında mesajı pencerede görünür. Nesne artık yoksa "Bu nesne artık yok; katalog yenilenebilir." ve "Katalogu yenile" düğmesi; yenileme pencereyi kapatmaz. Esc kapatır ve odağı gezgin satırına geri verir. Tablo menüsünde "DDL'i göster" henüz yok (ticket 09); view'ın trigger'ları ve matview'ın index'leri bu metne ticket 07'de eklenir.

Bu ticket DDL uç noktasının iskeletini kurar; sonraki türler ona yalnızca kendi okuyucularını ekler.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] server: `GET /api/baglantilar/:id/veritabanlari/:db/ddl?tur=&sema=&ad=` (+ türe göre `argumanlar` / `tablo`); erişim anahtarı; hedefin havuzundan kısa ömürlü client (Açık oturum sayılmaz); transaction içinde `SET LOCAL search_path` boş; adlar bind parametresiyle, katalog tablolarında adla aranır; yanıtlar `200 { ddl }`, `400`, `404 { hata: 'nesne-yok' }`, Postgres hatası mevcut biçimle. Bağlanmamış hedefte katalog uç noktasıyla aynı şifre/bağlanma davranışı.
- [x] core DDL modülü: view ve matview metni (tanım + açıklama), `;` ile biten ifadeler; tür → okuyucu eşlemesi sonraki türlere açık.
- [x] web: DDL görünümü penceresi mevcut diyalog bileşeniyle (odak tuzağı, Esc, odağın dönmesi), salt okunur CodeMirror (mevcut SQL renklendirmesi ve tema), dört durum (yükleniyor, metin, hata, nesne yok), "Kopyala", "Yeni konsolda aç", "Katalogu yenile".
- [x] web: view ve matview menüsüne "DDL'i göster"; gezgin satırında Shift+F10 / bağlam menüsü tuşu menüyü açar.
- [x] Testler: core (metin, açıklama, tırnak gerektiren ad, ifade bölücüyle bölünme); server, sahte Postgres ile (erişim anahtarı, `400`, `404`, hata iletimi); server, `describePg` ile (view ve matview gidiş-dönüşü: oku → şemayı düşür/yeniden kur → çalıştır → yeniden oku → aynı; başka şemadaki tabloya başvuran view'da ad nitelikli gelir); arayüz, sahte API ile (başlık ve rozet, Kopyala, Yeni konsolda aç hedefi ve aktif sekmenin değişmemesi, `404`'te uyarı ve yenileme isteği, Esc ve odak, Shift+F10).

## Comments
