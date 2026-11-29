import { useCallback, useEffect, useRef, useState } from "react";
import { ScanLine, Loader2, AlertCircle, Shuffle, Camera, Brain, ShieldCheck, Thermometer, RefreshCw } from "lucide-react";
import Header from "./components/Header";
import PhotoPicker from "./components/PhotoPicker";
import FruitPicker from "./components/FruitPicker";
import { ThermalSensor, GasSensor, Advanced } from "./components/SensorPanel";
import ResultPanel from "./components/ResultPanel";
import * as api from "./api";
import { labelText, shrink } from "./utils";

const DEFAULT_FRUITS = ["Banana", "Carrot", "Guava", "Indian Gooseberry", "Mango", "Tomato"];
const WAKE_TIMEOUT_MS = 150_000; // Render free instances can take ~1 min to wake up

function useHealth() {
  const [status, setStatus] = useState("connecting");
  const [health, setHealth] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer;
    const started = Date.now();
    const tick = async (n) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 20_000);
      try {
        const h = await api.getHealth(ctrl.signal);
        if (cancelled) return;
        setHealth(h);
        setStatus("online");
      } catch {
        if (cancelled) return;
        if (Date.now() - started > WAKE_TIMEOUT_MS) return setStatus("offline");
        setStatus(n === 0 ? "connecting" : "waking");
        timer = setTimeout(() => tick(n + 1), 3000);
      } finally {
        clearTimeout(t);
      }
    };
    tick(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [attempt]);

  return { status, health, retry: () => setAttempt((a) => a + 1) };
}

export default function App() {
  const { status, health, retry } = useHealth();
  const maxViews = health?.max_views || 6;
  const fruits = health?.fruits || DEFAULT_FRUITS;

  const [photos, setPhotos] = useState([]); // [{file, url}]
  const [fruit, setFruit] = useState("");
  const [ir, setIr] = useState({ enabled: false, file: null, tmin: "", tmax: "" });
  const [gas, setGas] = useState({ enabled: false, adc: "", rs: "", rs_r0: "", methane_ppm: "" });
  const [advOpen, setAdvOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState("");
  const [trueLabel, setTrueLabel] = useState(null);
  const [sampleLabel, setSampleLabel] = useState("");
  const [sampleBusy, setSampleBusy] = useState(false);
  const [rerun, setRerun] = useState(0);
  const resultRef = useRef(null);

  // ---------- photos ----------
  const photosRef = useRef(photos);
  const commitPhotos = (next) => {
    photosRef.current = next;
    setPhotos(next);
  };

  const addPhotos = useCallback(async (files, replace = false) => {
    const imgs = [...files].filter((f) => f.type.startsWith("image/") || f.type === "");
    if (!imgs.length) return;
    setError("");
    setTrueLabel(null);
    const shrunk = await Promise.all(imgs.map(shrink));
    let base = photosRef.current;
    if (replace) {
      base.forEach((p) => URL.revokeObjectURL(p.url));
      base = [];
    }
    const room = maxViews - base.length;
    if (shrunk.length > room) setError(`Up to ${maxViews} photos per item, so the extra ones were skipped.`);
    commitPhotos([...base, ...shrunk.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }))]);
  }, [maxViews]);

  const removePhoto = (i) => {
    setTrueLabel(null);
    const cur = photosRef.current;
    URL.revokeObjectURL(cur[i].url);
    commitPhotos(cur.filter((_, j) => j !== i));
  };
  const clearPhotos = () => {
    setTrueLabel(null);
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    commitPhotos([]);
    setResult(null);
  };

  // ---------- predict ----------
  const runPredict = useCallback(async ({ scroll = false } = {}) => {
    if (!photos.length || busy) return;
    setError("");
    const fd = new FormData();
    photos.forEach((p) => fd.append("srgb", p.file));
    fd.append("use_ir", ir.enabled);
    fd.append("use_gas", gas.enabled);
    if (fruit) fd.append("fruit", fruit);
    if (ir.enabled) {
      if (!ir.file) return setError("Thermal camera is on: upload a thermal image or switch it off.");
      if (ir.tmin === "" || ir.tmax === "") return setError("Thermal camera is on: enter the min and max temperature.");
      fd.append("ir", ir.file);
      fd.append("t_min", ir.tmin);
      fd.append("t_max", ir.tmax);
    }
    if (gas.enabled) {
      const keys = ["adc", "rs", "rs_r0", "methane_ppm"];
      if (keys.some((k) => gas[k] === "")) return setError("Methane sensor is on: fill in all four readings or switch it off.");
      keys.forEach((k) => fd.append(k, gas[k]));
    }

    setBusy(true);
    setSlow(false);
    const slowTimer = setTimeout(() => setSlow(true), 6000);
    if (scroll && window.matchMedia("(max-width: 960px)").matches) {
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    try {
      setResult(await api.predict(fd));
    } catch (e) {
      setError(e.message);
    } finally {
      clearTimeout(slowTimer);
      setBusy(false);
    }
  }, [photos, busy, ir, gas, fruit]);

  // re-run automatically when a setting changes after a result is shown
  useEffect(() => {
    if (rerun) runPredict();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rerun]);
  const bump = () => result && setRerun((n) => n + 1);

  const changeFruit = (f) => { setFruit(f); bump(); };
  const toggleIr = (on) => { setIr((s) => ({ ...s, enabled: on })); bump(); };
  const toggleGas = (on) => { setGas((s) => ({ ...s, enabled: on })); bump(); };

  // ---------- dataset sample (only when the server has the dataset) ----------
  const loadSample = async () => {
    setError("");
    setSampleBusy(true);
    try {
      const s = await api.getSample(sampleLabel);
      const photo = await api.fetchFile(s.srgb.url, s.srgb.name);
      await addPhotos([photo], true);
      if (s.ir) {
        const irFile = await api.fetchFile(s.ir.url, s.ir.name);
        setIr({ enabled: true, file: irFile, tmin: String(s.ir.t_min), tmax: String(s.ir.t_max) });
      } else {
        setIr((x) => ({ ...x, enabled: false, file: null }));
      }
      if (s.gas) {
        setGas({ enabled: true, adc: String(s.gas.adc), rs: String(s.gas.rs), rs_r0: String(s.gas.rs_r0), methane_ppm: String(s.gas.methane_ppm) });
      } else {
        setGas((g) => ({ ...g, enabled: false }));
      }
      setAdvOpen(Boolean(s.ir || s.gas));
      setFruit("");
      setTrueLabel(s.label);
      setRerun((n) => n + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setSampleBusy(false);
    }
  };

  const activeSensors = (ir.enabled ? 1 : 0) + (gas.enabled ? 1 : 0);
  const canPredict = photos.length > 0 && !busy && status !== "offline";

  return (
    <>
      <Header status={status} />
      <div className="bg-blobs" aria-hidden="true"><span /><span /><span /></div>

      <main id="top">
        <section className="hero">
          <span className="hero-pill"><ShieldCheck size={15} /> AI food spoilage detection</span>
          <h1>
            Is it still <em>fresh</em>?
          </h1>
          <p className="hero-sub">
            Snap a photo of your fruit or vegetable and SpoilCheck's deep-learning models spot rot, mould and decay in
            seconds. Add thermal and gas sensors for an even sharper verdict.
          </p>
          <div className="hero-stats">
            <div><b>98%</b><span>accuracy with camera + thermal fusion*</span></div>
            <div><b>6</b><span>produce types</span></div>
            <div><b>3</b><span>sensors fused</span></div>
          </div>
        </section>

        {status === "waking" && (
          <div className="banner">
            <Loader2 size={18} className="spin" />
            <p><b>Waking up the AI server…</b> It sleeps when nobody is using it, so the first visit can take up to a minute.</p>
          </div>
        )}
        {status === "offline" && (
          <div className="banner banner-bad">
            <AlertCircle size={18} />
            <p><b>Can't reach the server.</b> Check that the backend is running and that <code>VITE_API_URL</code> points to it.</p>
            <button type="button" className="btn btn-soft" onClick={retry}><RefreshCw size={15} /> Retry</button>
          </div>
        )}

        <section id="scan" className="workspace">
          <div className="card scan-card">
            <div className="card-head">
              <span className="step">1</span>
              <div>
                <h2>Add photos</h2>
                <p>Clear, well-lit shots work best. Show every side if you can.</p>
              </div>
            </div>

            <PhotoPicker
              photos={photos}
              maxViews={maxViews}
              onAdd={addPhotos}
              onRemove={removePhoto}
              onClear={clearPhotos}
              scanning={busy}
            />

            <div className="card-head">
              <span className="step">2</span>
              <div>
                <h2>What is it?</h2>
                <p>Optional. Choosing it means the AI only has to judge fresh vs spoiled.</p>
              </div>
            </div>
            <FruitPicker fruits={fruits} value={fruit} onChange={changeFruit} />

            <Advanced open={advOpen} setOpen={setAdvOpen} activeCount={activeSensors}>
              <ThermalSensor ir={ir} setIr={setIr} onToggle={toggleIr} />
              <GasSensor gas={gas} setGas={setGas} onToggle={toggleGas} />
            </Advanced>

            {health?.samples_available && (
              <div className="sample">
                <select value={sampleLabel} onChange={(e) => setSampleLabel(e.target.value)} aria-label="Dataset class">
                  <option value="">Random dataset sample</option>
                  {health.sample_labels.map((l) => <option key={l} value={l}>{labelText(l)}</option>)}
                </select>
                <button type="button" className="btn btn-soft" onClick={loadSample} disabled={sampleBusy || busy}>
                  {sampleBusy ? <Loader2 size={15} className="spin" /> : <Shuffle size={15} />} Load sample
                </button>
              </div>
            )}

            {error && (
              <div className="error" role="alert"><AlertCircle size={17} /> {error}</div>
            )}

            <div className="cta-wrap">
              <button type="button" className="btn btn-primary btn-cta" disabled={!canPredict} onClick={() => runPredict({ scroll: true })}>
                {busy ? <Loader2 size={20} className="spin" /> : <ScanLine size={20} />}
                {busy ? "Analysing…" : photos.length > 1 ? `Check freshness · ${photos.length} photos` : "Check freshness"}
              </button>
            </div>
          </div>

          <div className="card result-card" ref={resultRef} aria-live="polite">
            <ResultPanel result={result} busy={busy} slow={slow} photoCount={photos.length} photos={photos} trueLabel={trueLabel} />
          </div>
        </section>

        <section id="how" className="how">
          <h2>How SpoilCheck works</h2>
          <div className="how-grid">
            <article>
              <span className="how-icon"><Camera size={22} /></span>
              <h3>1 · Capture</h3>
              <p>Take one or more photos of the same item. Photos are resized in your browser, so uploads stay small and fast.</p>
            </article>
            <article>
              <span className="how-icon"><Brain size={22} /></span>
              <h3>2 · Analyse</h3>
              <p>A ConvNeXt vision model looks for colour change, spots, mould and wrinkles. A thermal ResNet and a gas model can join in.</p>
            </article>
            <article>
              <span className="how-icon"><Thermometer size={22} /></span>
              <h3>3 · Fuse &amp; decide</h3>
              <p>A late-fusion network combines every available sensor into one verdict, with a spoilage-risk score and honest "not sure" warnings.</p>
            </article>
          </div>
        </section>
      </main>

      <footer className="footer">
        <p>
          <b>SpoilCheck</b> · Multimodal fruit &amp; vegetable spoilage detection. *Measured on the TR-6 test set (camera
          alone: 95.9%). Results on everyday photos can differ. A decision aid, not a food-safety guarantee.
        </p>
      </footer>
    </>
  );
}
