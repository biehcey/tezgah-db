import { describe, expect, it } from 'vitest';
import css from './styles.css?raw';

interface Kural {
  secici: string;
  bildirimler: [ozellik: string, deger: string][];
}

/** Yorumları atıp en içteki `secici { ... }` bloklarını çıkarır (@media içindekiler dahil). */
function kurallar(metin: string): Kural[] {
  const temiz = metin.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...temiz.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    secici: m[1]!.trim().replace(/\s+/g, ' '),
    bildirimler: m[2]!
      .split(';')
      .map((b) => b.trim())
      .filter(Boolean)
      .map((b) => {
        const i = b.indexOf(':');
        return [b.slice(0, i).trim(), b.slice(i + 1).trim()] as [string, string];
      }),
  }));
}

const KURALLAR = kurallar(css);
/** Token'ların tanımlandığı bloklar (`:root`, tema seçicileri). */
const tokenBloku = (k: Kural) => k.secici.startsWith(':root');
/** Kuralların token (`--…`) bildirimleri, sırasıyla. */
const tokenBildirimleri = (kurallar: Kural[]) => kurallar.flatMap((k) => k.bildirimler.filter(([o]) => o.startsWith('--')));
const TOKENLAR = new Map(tokenBildirimleri(KURALLAR.filter(tokenBloku)));
const KULLANIM = KURALLAR.filter((k) => !tokenBloku(k));

/**
 * Verilen token bloklarını sırayla uygulayıp (sonraki öncekini ezer) bir token'ın `var()` zincirini
 * çözer; sonuç `#rrggbb` olmalı.
 */
function tokenDegeri(bloklar: string[]) {
  const tablo = new Map(bloklar.flatMap((secici) => tokenBildirimleri(KURALLAR.filter((k) => k.secici === secici))));
  return function coz(ad: string): string {
    const d = tablo.get(ad);
    if (d === undefined) throw new Error(`${ad} tanımlı değil`);
    const zincir = /^var\((--[a-z0-9-]+)\)$/.exec(d);
    if (zincir) return coz(zincir[1]!);
    if (!/^#[0-9a-f]{6}$/i.test(d)) throw new Error(`${ad}: ${d} hex değil`);
    return d;
  };
}

/** WCAG 2.x kontrast oranı (göreli parlaklık). */
function kontrast(a: string, b: string): number {
  const parlaklik = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [acik, koyu] = [parlaklik(a), parlaklik(b)].sort((x, y) => y - x);
  return (acik! + 0.05) / (koyu! + 0.05);
}

/** `ozellik`e uyan ve değeri `uygun` olmayan bildirimler, okunur biçimde. */
const ihlaller = (ozellik: RegExp, uygun: (deger: string) => boolean) =>
  KULLANIM.flatMap((k) =>
    k.bildirimler.filter(([o, d]) => ozellik.test(o) && !uygun(d)).map(([o, d]) => `${k.secici} { ${o}: ${d} }`),
  );

const tokenli = (deger: string, serbest: RegExp) =>
  deger.split(/\s+(?![^(]*\))/).every((parca) => /^var\(--[a-z0-9-]+\)$/.test(parca) || serbest.test(parca));

describe('stil dosyası token sözleşmesi', () => {
  it('stil dosyası okunur', () => {
    expect(KULLANIM.length).toBeGreaterThan(100);
  });

  it('yazı boyutu, köşe yarıçapı ve font ailesi yalnızca token\'dan gelir', () => {
    expect([
      ...ihlaller(/^font-size$/, (d) => tokenli(d, /^inherit$/)),
      ...ihlaller(/^border(-[a-z]+)*-radius$/, (d) => tokenli(d, /^0$/)),
      ...ihlaller(/^font-family$/, (d) => tokenli(d, /^inherit$/)),
    ]).toEqual([]);
  });

  it('boşluklar (padding, margin, gap) boşluk ölçeğinden gelir', () => {
    expect(
      ihlaller(/^(padding|margin|gap|row-gap|column-gap)(-[a-z]+)?$/, (d) => tokenli(d, /^(0|auto|\d+vh)$/)),
    ).toEqual([]);
  });

  it('yazı ölçeği 11 px\'ten küçük değer içermez', () => {
    const boyutlar = [...TOKENLAR].filter(([ad]) => ad.startsWith('--yazi-')).map(([, d]) => parseFloat(d));
    expect(boyutlar.length).toBeGreaterThan(0);
    expect(boyutlar.filter((b) => b < 11)).toEqual([]);
  });

  it('kullanılan her token tanımlıdır', () => {
    const kullanilan = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]!));
    // Satır ve başlık yüksekliğini SonucGridi.tsx satır içi stil olarak verir.
    const disaridan = new Set(['--grid-satir', '--grid-baslik']);
    expect([...kullanilan].filter((ad) => !TOKENLAR.has(ad) && !disaridan.has(ad))).toEqual([]);
  });

  it('renkler yalnızca token tanımlarında literal yazılır', () => {
    const renkli = KULLANIM.flatMap((k) =>
      k.bildirimler.filter(([, d]) => /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(d)).map(([o, d]) => `${k.secici} { ${o}: ${d} }`),
    );
    expect(renkli).toEqual([]);
  });

  it('odak halkası global ve token\'lıdır; odak gizlenmez', () => {
    const halka = KULLANIM.find((k) => k.secici === ':focus-visible');
    expect(halka?.bildirimler).toContainEqual(['outline', '2px solid var(--odak-halkasi)']);
    // Filtre kutusunun editörü kendi çerçevesinin `:focus-within` halkasıyla belli olur.
    const istisna = new Set(['.filtre-editoru .cm-editor.cm-focused']);
    const gizleyen = KULLANIM.filter(
      (k) => !istisna.has(k.secici) && k.bildirimler.some(([o, d]) => o === 'outline' && /^(none|0)$/.test(d)),
    ).map((k) => k.secici);
    expect(gizleyen).toEqual([]);
  });

  it('koyu tema sistemden gelir, `data-theme` verilirse onu izler; prod rengi temadan bağımsızdır', () => {
    const secici = (s: string) => KURALLAR.filter((k) => k.secici === s);
    const koyuSistem = secici(":root:not([data-theme='acik'])");
    const koyuElle = secici(":root[data-theme='koyu']");
    expect(koyuSistem).toHaveLength(1);
    expect(koyuElle).toHaveLength(1);
    expect(koyuSistem[0]!.bildirimler).toEqual(koyuElle[0]!.bildirimler);
    expect(css).toMatch(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme='acik'\]\)/);
    const prodTanimlari = KURALLAR.filter(tokenBloku).filter((k) => k.bildirimler.some(([o]) => o === '--env-prod'));
    expect(prodTanimlari.map((k) => k.secici)).toEqual([':root']);
  });

  it('arayüz tek yazı ailesiyle (mono) yazılır', () => {
    expect(TOKENLAR.get('--font-ui')).toBe('var(--font-mono)');
  });

  it('kontroller köşesizdir; yalnızca tam yuvarlak (nokta, hap) token\'ı kalır', () => {
    expect(['--yaricap-kucuk', '--yaricap-orta', '--yaricap-buyuk'].map((ad) => TOKENLAR.get(ad))).toEqual(['0', '0', '0']);
    expect(TOKENLAR.get('--yaricap-tam')).toBe('999px');
  });

  describe.each([
    ['açık', [':root']],
    ['koyu', [':root', ":root[data-theme='koyu']"]],
  ])('%s temada kontrast (WCAG)', (_tema, bloklar) => {
    const deger = tokenDegeri(bloklar);
    const zeminler = ['--zemin', '--kenar-zemin'];
    const metinler = ['--metin', '--soluk', '--vurgu-metin', '--uyari', '--dikkat', '--basarili'];
    const sozdizimi = [...TOKENLAR.keys()].filter((ad) => ad.startsWith('--sozdizimi-') && ad !== '--sozdizimi-gecersiz');

    it('metin ve sözdizimi renkleri zeminlerde en az 4.5:1', () => {
      const dusuk = zeminler.flatMap((z) =>
        [...metinler, ...sozdizimi].map((m) => [`${m} / ${z}`, kontrast(deger(m), deger(z))] as const).filter(([, o]) => o < 4.5),
      );
      expect(dusuk).toEqual([]);
    });

    it('grid başlığı ve durum çubuğu zemininde (--gri-3) metin en az 4.5:1', () => {
      expect(['--metin', '--soluk', '--vurgu-metin'].map((m) => [m, kontrast(deger(m), deger('--gri-3'))] as const).filter(([, o]) => o < 4.5)).toEqual([]);
    });

    it('dolu vurgu ve prod kırmızısı üstündeki yazı en az 4.5:1, girdi kenarı zeminlerde en az 3:1', () => {
      expect(['--vurgu-dolu', '--vurgu'].map((z) => kontrast(deger('--vurgu-zit'), deger(z))).filter((o) => o < 4.5)).toEqual([]);
      expect(kontrast(deger('--metin-zit'), deger('--env-prod'))).toBeGreaterThanOrEqual(4.5);
      expect(zeminler.map((z) => kontrast(deger('--kenar-girdi'), deger(z))).filter((o) => o < 3)).toEqual([]);
    });
  });

  it('vurgu dolgusunun üstündeki yazı ve işaret --vurgu-zit kullanır', () => {
    const vurguZeminli = KULLANIM.filter((k) =>
      k.bildirimler.some(([o, d]) => o === 'background' && /^var\(--(vurgu|vurgu-dolu)\)$/.test(d)),
    );
    expect(vurguZeminli.length).toBeGreaterThan(0);
    const yanlis = vurguZeminli
      .map((k) => [k.secici, new Map(k.bildirimler).get('color')] as const)
      .filter(([secici, renk]) => renk !== undefined && renk !== 'var(--vurgu-zit)' && !secici.includes('::'));
    expect(yanlis).toEqual([]);
    const isaret = KULLANIM.find((k) => k.secici === '.secim-girdisi::before');
    expect(new Map(isaret?.bildirimler).get('background')).toBe('var(--vurgu-zit)');
  });

  it('sonuç grid\'i zebra satırlıdır; üzerine gelinen satır zebranın önüne geçer', () => {
    const sira = (bul: (s: string) => boolean) => KULLANIM.findIndex((k) => bul(k.secici));
    const zebra = sira((s) => s.startsWith('.grid-veri-satiri:is([aria-rowindex'));
    const hover = sira((s) => s === '.grid-veri-satiri:hover');
    expect(zebra).toBeGreaterThan(-1);
    expect(new Map(KULLANIM[zebra]!.bildirimler).get('background')).toBe('var(--kenar-zemin)');
    expect(hover).toBeGreaterThan(zebra);
  });

  it('Sorgu geçmişi çekmecesi akıştan çıkar (editörü daraltmaz); Durum çubuğu tek satırdır', () => {
    const kural = (secici: string) => new Map(KULLANIM.find((k) => k.secici === secici)?.bildirimler);
    expect(kural('.gecmis-cekmecesi').get('position')).toBe('absolute');
    expect(kural('.konsol-govde').get('position')).toBe('relative');
    expect(kural('.durum-cubugu').get('white-space')).toBe('nowrap');
    expect(kural('.script-cubugu').get('flex-wrap') ?? 'nowrap').toBe('nowrap');
  });
});
