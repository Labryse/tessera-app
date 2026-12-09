// The studio tabs that make a theme its own world, the way the special themes do:
// what lies over the window (scanlines, a passing band of light, drifting
// particles), how things arrive and answer, and the shape and weight of the controls.
import type { Controls, Effects, Motion, ParticleKind } from '../../lib/customThemes';
import { ColorField } from './ColorField';
import { Flip, Group, Seg, Slider, type Ctx } from './controls';
import { t } from '../../lib/i18n';

// ready-made sets, a starting point the user then shapes
const LOOKS: { id: string; label: string; fx: Effects; motion?: Motion; controls?: Controls }[] = [
  { id: 'crt', label: t('Tüplü ekran'), fx: { scanlines: 55, vignette: 45, flicker: true, sweep: true, sweepDir: 'down', sweepSpeed: 9, sweepStrength: 22, glow: 45, coverTint: 'accent', coverReveal: true, coverLines: true },
    motion: { page: 'steps', caret: true }, controls: { search: 'prompt', buttons: 'brackets', switch: 'square', progress: 'segmented', chips: 'square' } },
  { id: 'bubbles', label: t('Baloncuklar'), fx: { particles: 'bubbles', particleCount: 16, particleSpeed: 60, vignette: 10 },
    motion: { page: 'rise', press: 'bounce' }, controls: { buttons: 'pill', switch: 'base', progress: 'striped', chips: 'base' } },
  { id: 'snow', label: t('Kar'), fx: { particles: 'snow', particleCount: 28, particleSpeed: 50, particleColor: '#ffffff', vignette: 20 }, motion: { page: 'fade' } },
  { id: 'embers', label: t('Kor'), fx: { particles: 'embers', particleCount: 22, particleSpeed: 26, vignette: 40, glow: 20 }, motion: { page: 'blur' } },
  { id: 'film', label: t('Eski film'), fx: { grain: 55, vignette: 60, flicker: true, coverTint: 'sepia', coverReveal: true }, motion: { page: 'fade', speed: 160 } },
  { id: 'stars', label: t('Yıldızlar'), fx: { particles: 'sparkles', particleCount: 30, glow: 15 }, motion: { page: 'zoom' } },
];

export function EffectsTab({ d, part, change, swatches }: Ctx) {
  const e: Effects = d.effects ?? {};
  const set = (p: Partial<Effects>) => part('effects', p);
  const pk = e.particles ?? 'none';
  const apply = (id: string) => {
    const l = LOOKS.find((x) => x.id === id);
    if (!l) return;
    change((x) => ({ ...x, effects: { ...l.fx }, motion: { ...(x.motion ?? {}), ...(l.motion ?? {}) }, controls: { ...(x.controls ?? {}), ...(l.controls ?? {}) } }));
  };
  return (
    <>
      <Group title={t('Hazır görünümler')} onReset={() => change((x) => ({ ...x, effects: null }))}>
        <div className="sd-looks">
          {LOOKS.map((l) => <button key={l.id} className={`sd-look is-${l.id}`} onClick={() => apply(l.id)}><i />{l.label}</button>)}
        </div>
      </Group>
      <Group title={t('Ekran')} onReset={() => set({ scanlines: 0, vignette: 0, grain: 0, flicker: false })}>
        <Slider label={t('Tarama çizgileri')} value={e.scanlines ?? 0} min={0} max={100} unit="%" onChange={(v) => set({ scanlines: v })} />
        <Slider label={t('Kenar kararması')} value={e.vignette ?? 0} min={0} max={100} unit="%" onChange={(v) => set({ vignette: v })} />
        <Slider label={t('Film greni')} value={e.grain ?? 0} min={0} max={100} unit="%" onChange={(v) => set({ grain: v })} />
        <Slider label={t('Yazı parlaması')} value={e.glow ?? 0} min={0} max={100} unit="%" onChange={(v) => set({ glow: v })} />
        <Flip label={t('Titreşim')} on={!!e.flicker} onChange={(v) => set({ flicker: v })} />
      </Group>
      <Group title={t('Geçen ışık')} onReset={() => set({ sweep: false })}>
        <Flip label={t('Ekrandan bir ışık bandı geçsin')} on={!!e.sweep} onChange={(v) => set({ sweep: v })} />
        {e.sweep && (
          <>
            <Seg label={t('Yön')} value={e.sweepDir ?? 'down'} onChange={(v) => set({ sweepDir: v })} options={[{ id: 'down', label: t('Aşağı') }, { id: 'up', label: t('Yukarı') }, { id: 'right', label: t('Sağa') }]} />
            <Slider label={t('Bir geçiş')} value={e.sweepSpeed ?? 9} min={2} max={60} unit={t(' sn')} onChange={(v) => set({ sweepSpeed: v })} />
            <Slider label={t('Belirginlik')} value={e.sweepStrength ?? 30} min={5} max={100} unit="%" onChange={(v) => set({ sweepStrength: v })} />
            <ColorField label={t('Işığın rengi')} value={e.sweepColor} fallback="var(--accent)" onChange={(v) => set({ sweepColor: v })} onClear={() => set({ sweepColor: undefined })} swatches={swatches} />
          </>
        )}
      </Group>
      <Group title={t('Parçacıklar')} onReset={() => set({ particles: 'none' })}>
        <Seg value={pk} onChange={(v: ParticleKind) => set({ particles: v })} options={[
          { id: 'none', label: t('Yok') }, { id: 'bubbles', label: t('Baloncuk') }, { id: 'snow', label: t('Kar') }, { id: 'sparkles', label: t('Yıldız') }, { id: 'embers', label: t('Kıvılcım') },
        ]} />
        {pk !== 'none' && (
          <>
            <Slider label={t('Sayı')} value={e.particleCount ?? 18} min={2} max={60} onChange={(v) => set({ particleCount: v })} />
            {pk !== 'sparkles' && <Slider label={t('Ekranı geçme süresi')} value={e.particleSpeed ?? 40} min={4} max={180} unit={t(' sn')} onChange={(v) => set({ particleSpeed: v })} />}
            <ColorField label={t('Rengi')} value={e.particleColor} fallback={pk === 'embers' ? '#ff9a3c' : pk === 'snow' ? '#ffffff' : 'var(--accent)'} onChange={(v) => set({ particleColor: v })} onClear={() => set({ particleColor: undefined })} swatches={swatches} />
          </>
        )}
      </Group>
      <Group title={t('Kapaklar')} onReset={() => set({ coverTint: 'none', coverLines: false })}>
        <Seg label={t('Renk')} value={e.coverTint ?? 'none'} onChange={(v) => set({ coverTint: v })} options={[
          { id: 'none', label: t('Olduğu gibi') }, { id: 'mono', label: t('Siyah beyaz') }, { id: 'accent', label: t('Vurgu tonunda') }, { id: 'sepia', label: t('Sepya') },
        ]} />
        {(e.coverTint ?? 'none') !== 'none' && <Flip label={t('Üstüne gelince gerçek renkleri')} on={e.coverReveal !== false} onChange={(v) => set({ coverReveal: v })} />}
        <Flip label={t('Kapaklarda tarama çizgileri')} on={!!e.coverLines} onChange={(v) => set({ coverLines: v })} />
      </Group>
      <Group title={t('İmleç')} onReset={() => set({ cursor: 'base' })}>
        <Seg value={e.cursor ?? 'base'} onChange={(v) => set({ cursor: v })} options={[{ id: 'base', label: t('Windows') }, { id: 'pixel', label: t('Pikselli') }, { id: 'crosshair', label: t('Nişangâh') }]} />
      </Group>
    </>
  );
}

export function MotionTab({ d, part }: Ctx) {
  const m: Motion = d.motion ?? {};
  const set = (p: Partial<Motion>) => part('motion', p);
  return (
    <>
      <Group title={t('Sayfalar nasıl gelsin')} onReset={() => set({ page: 'base' })}>
        <Seg value={m.page ?? 'base'} onChange={(v) => set({ page: v })} options={[
          { id: 'base', label: t('Temelin') }, { id: 'fade', label: t('Belirsin') }, { id: 'rise', label: t('Yükselsin') }, { id: 'zoom', label: t('Yaklaşsın') },
          { id: 'slide', label: t('Kaysın') }, { id: 'wipe', label: t('Silinerek') }, { id: 'steps', label: t('Satır satır') }, { id: 'blur', label: t('Netleşsin') }, { id: 'none', label: t('Hemen') },
        ]} />
      </Group>
      <Group title={t('Hız')} onReset={() => set({ speed: 100 })}>
        <Slider label={t('Animasyon süresi')} value={m.speed ?? 100} min={25} max={300} step={5} unit="%" onChange={(v) => set({ speed: v })} />
        <Flip label={t('Kapaklar sırayla gelsin')} on={m.tiles !== false} onChange={(v) => set({ tiles: v })} />
      </Group>
      <Group title={t('Butona basınca')} onReset={() => set({ press: 'base' })}>
        <Seg value={m.press ?? 'base'} onChange={(v) => set({ press: v })} options={[
          { id: 'base', label: t('Temelin') }, { id: 'press', label: t('Çöksün') }, { id: 'bounce', label: t('Zıplasın') }, { id: 'wiggle', label: t('Kıpırdasın') },
        ]} />
        <div className="sd-demo"><button className="btn btn-accent">{t('Oyna')}</button><button className="btn">{t('Düzenle')}</button></div>
      </Group>
      <Group title={t('Arama kutusu')}>
        <Flip label={t('Yanıp sönen imleç')} on={!!m.caret} onChange={(v) => set({ caret: v })} />
      </Group>
    </>
  );
}

export function ControlsTab({ d, part, swatches }: Ctx) {
  const c: Controls = d.controls ?? {};
  const set = (p: Partial<Controls>) => part('controls', p);
  return (
    <>
      <Group title={t('Arama kutusu')} onReset={() => set({ search: 'base' })}>
        <Seg value={c.search ?? 'base'} onChange={(v) => set({ search: v })} options={[
          { id: 'base', label: t('Temelin') }, { id: 'underline', label: t('Alt çizgi') }, { id: 'pill', label: t('Hap') }, { id: 'boxed', label: t('Kutu') }, { id: 'prompt', label: t('Komut satırı') },
        ]} />
      </Group>
      <Group title={t('Butonlar')} onReset={() => set({ buttons: 'base', buttonCaps: false })}>
        <Seg value={c.buttons ?? 'base'} onChange={(v) => set({ buttons: v })} options={[
          { id: 'base', label: t('Temelin') }, { id: 'square', label: t('Köşeli') }, { id: 'pill', label: t('Hap') }, { id: 'brackets', label: t('[ Köşeli parantez ]') },
        ]} />
        <Flip label={t('Büyük harf')} on={!!c.buttonCaps} onChange={(v) => set({ buttonCaps: v })} />
        <div className="sd-demo"><button className="btn btn-accent" tabIndex={-1}>{t('Oyna')}</button><button className="btn" tabIndex={-1}>{t('Düzenle')}</button></div>
      </Group>
      <Group title={t('Anahtarlar')} onReset={() => set({ switch: 'base' })}>
        <Seg value={c.switch ?? 'base'} onChange={(v) => set({ switch: v })} options={[
          { id: 'base', label: t('Temelin') }, { id: 'square', label: t('Köşeli') }, { id: 'thin', label: t('İnce ray') }, { id: 'check', label: t('Onay kutusu') },
        ]} />
        <div className="sd-demo"><span className="switch is-on"><span className="switch-knob" /></span><span className="switch"><span className="switch-knob" /></span></div>
      </Group>
      <Group title={t('İlerleme çubukları')} onReset={() => set({ progress: 'base' })}>
        <Seg value={c.progress ?? 'base'} onChange={(v) => set({ progress: v })} options={[
          { id: 'base', label: t('Temelin') }, { id: 'thin', label: t('İnce') }, { id: 'thick', label: t('Kalın') }, { id: 'striped', label: t('Çizgili') }, { id: 'segmented', label: t('Bölmeli') }, { id: 'glow', label: t('Parlayan') },
        ]} />
        <div className="sd-demo is-wide"><div className="progress"><span style={{ width: '62%' }} /></div></div>
      </Group>
      <Group title={t('Etiketler')} onReset={() => set({ chips: 'base' })}>
        <Seg value={c.chips ?? 'base'} onChange={(v) => set({ chips: v })} options={[
          { id: 'base', label: t('Temelin') }, { id: 'outline', label: t('Çerçeve') }, { id: 'square', label: t('Köşeli') }, { id: 'underline', label: t('Alt çizgi') },
        ]} />
        <div className="sd-demo"><button className="chip is-on" tabIndex={-1}>{t('Seçili')}</button><button className="chip" tabIndex={-1}>{t('Etiket')}</button></div>
      </Group>
      <Group title={t('Çizgi kalınlıkları')} onReset={() => change0(set)}>
        <Slider label={t('Butonlar ve kutular')} value={c.lines ?? 1} min={0} max={4} step={0.5} unit="px" onChange={(v) => set({ lines: v })} />
        <Slider label={t('Satır ayırıcıları')} value={c.divider ?? 1} min={0} max={4} step={0.5} unit="px" onChange={(v) => set({ divider: v })} />
        <Slider label={t('Klavye odağı halkası')} value={c.focus ?? 2} min={1} max={5} step={0.5} unit="px" onChange={(v) => set({ focus: v })} />
        <Slider label={t('Kapak çerçevesi')} value={c.coverFrame ?? 0} min={0} max={8} step={0.5} unit="px" onChange={(v) => set({ coverFrame: v })} />
        {(c.coverFrame ?? 0) > 0 && <ColorField label={t('Çerçeve rengi')} value={c.coverFrameColor} fallback="var(--text)" onChange={(v) => set({ coverFrameColor: v })} onClear={() => set({ coverFrameColor: undefined })} swatches={swatches} />}
      </Group>
    </>
  );
}

const change0 = (set: (p: Partial<Controls>) => void) => set({ lines: undefined, divider: undefined, focus: undefined, coverFrame: undefined });
