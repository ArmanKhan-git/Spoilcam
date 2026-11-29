import {
  AlertTriangle, CheckCircle2, XCircle, Camera, Thermometer, Wind, Cpu, Timer, ScanSearch, Info,
} from "lucide-react";
import Gauge from "./Gauge";
import { emojiFor, labelText, pct } from "../utils";

function Empty() {
  return (
    <div className="result-empty">
      <div className="produce-orbit" aria-hidden="true">
        <span>🍅</span><span>🍌</span><span>🥕</span><span>🥭</span><span>🍐</span><span>🫒</span>
        <div className="orbit-core"><ScanSearch size={34} /></div>
      </div>
      <h3>Ready when you are</h3>
      <p>Add a photo of your produce and press <b>Check freshness</b>. You'll get a verdict, a spoilage-risk score and what each AI model thinks.</p>
    </div>
  );
}

function Loading({ count, slow }) {
  return (
    <div className="result-loading">
      <div className="loader-ring"><ScanSearch size={30} /></div>
      <h3>Analysing {count > 1 ? `${count} photos` : "your photo"}…</h3>
      <ul className="loader-steps">
        <li>Reading colour &amp; texture</li>
        <li>Looking for spots, mould &amp; bruising</li>
        <li>Combining sensor signals</li>
      </ul>
      {slow && <p className="hint">The server is probably waking up after being idle. The first check can take up to a minute.</p>}
    </div>
  );
}

function Alerts({ d }) {
  const f = d.fusion;
  const views = d.views || [];
  const items = [];
  if (d.fruit_given) {
    items.push({ tone: "info", text: <>Produce set to <b>{d.fruit_given}</b>, so the model only decided fresh or spoiled.</> });
  } else if (f.unsure_fruit) {
    const c = f.fruit_candidates.map((x) => `${x.variety} ${pct(x.probability, 0)}`).join(", ");
    items.push({ tone: "warn", text: <>Not sure which produce this is <b>({c})</b>. Pick it above for a more reliable answer.</> });
  }
  if (f.unsure_state) {
    items.push({ tone: "warn", text: <>Borderline: the spoilage risk of <b>{pct(f.spoiled_probability)}</b> is close to 50%. Check it by smell and touch too.</> });
  }
  if (views.length > 1 && d.views_spoiled > 0 && f.state === "Fresh") {
    items.push({ tone: "warn", text: <><b>{d.views_spoiled} of {views.length} photos</b> look spoiled on their own. Rot often starts on one side, so check that side.</> });
  }
  if (!items.length) return null;
  return (
    <div className="alerts">
      {items.map((it, i) => (
        <div key={i} className={`alert alert-${it.tone}`}>
          {it.tone === "warn" ? <AlertTriangle size={17} /> : <Info size={17} />}
          <p>{it.text}</p>
        </div>
      ))}
    </div>
  );
}

function ModelCard({ icon: Icon, name, sub, m, highlight }) {
  const off = !m;
  return (
    <div className={`model-card ${off ? "is-off" : ""} ${highlight ? "is-main" : ""}`}>
      <div className="model-top">
        <span className="model-icon"><Icon size={16} /></span>
        <div>
          <b>{name}</b>
          <small>{sub}</small>
        </div>
      </div>
      {off ? (
        <p className="model-off">Sensor off</p>
      ) : (
        <>
          <p className="model-pred">
            {emojiFor(m.variety)} {m.variety} <span className={`tag ${m.state === "Fresh" ? "fresh" : "spoiled"}`}>{m.state}</span>
          </p>
          <div className="mini-bar"><span style={{ width: pct(m.confidence) }} /></div>
          <small className="model-conf">{pct(m.confidence)} confidence</small>
        </>
      )}
    </div>
  );
}

export default function ResultPanel({ result: d, busy, slow, photoCount, photos, trueLabel }) {
  if (busy) return <Loading count={photoCount} slow={slow} />;
  if (!d) return <Empty />;

  const f = d.fusion;
  const fresh = f.state === "Fresh";
  const views = d.views || [];
  const sideWarn = views.length > 1 && d.views_spoiled > 0 && fresh;
  const unsure = f.unsure_state || f.unsure_fruit || sideWarn;
  const tone = f.unsure_state ? "warn" : fresh ? "fresh" : "spoiled";
  const ok = trueLabel ? trueLabel === f.label : null;

  return (
    <div className="result">
      <div className={`verdict tone-${tone}`}>
        <div className="verdict-text">
          <span className="eyebrow">
            {views.length > 1 ? `Final verdict · ${views.length} photos` : "Final verdict"}
          </span>
          <h2 className="verdict-title">
            {f.unsure_state ? <AlertTriangle size={30} /> : fresh ? <CheckCircle2 size={30} /> : <XCircle size={30} />}
            {f.unsure_state ? "Hard to tell" : fresh ? "Looks fresh" : "Spoiled"}
          </h2>
          <p className="verdict-fruit">
            <span className="verdict-emoji">{emojiFor(f.variety)}</span>
            <span>
              <b>{f.variety}</b>
              <small>{pct(f.confidence)} confidence{unsure && !f.unsure_state ? " · see notes" : ""}</small>
            </span>
          </p>
          <p className="verdict-advice">
            {f.unsure_state
              ? "The signals are mixed. Inspect it closely before eating."
              : fresh
                ? "No clear signs of spoilage. Good to use."
                : "Shows signs of spoilage. Better not to eat it."}
          </p>
        </div>
        <Gauge value={f.spoiled_probability} tone={tone} />
      </div>

      {trueLabel && (
        <p className={`truth ${ok ? "ok" : "bad"}`}>
          {ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
          {ok ? "Correct" : "Wrong"}: the dataset label is {labelText(trueLabel)}
        </p>
      )}

      <Alerts d={d} />

      <div className="chips">
        <span className="chip on"><Camera size={14} /> Camera{views.length > 1 ? ` ×${views.length}` : ""}</span>
        <span className={`chip ${d.sensors_used.ir ? "on" : "off"}`}><Thermometer size={14} /> Thermal {d.sensors_used.ir ? "" : "off"}</span>
        <span className={`chip ${d.sensors_used.gas ? "on" : "off"}`}><Wind size={14} /> Methane {d.sensors_used.gas ? "" : "off"}</span>
      </div>

      {views.length > 1 && (
        <section className="block">
          <h4>Each photo</h4>
          <ul className="views">
            {views.map((v, i) => (
              <li key={i} className={v.state === "Fresh" ? "fresh" : "spoiled"}>
                {photos[i] && <img src={photos[i].url} alt={`Photo ${i + 1}`} />}
                <div>
                  <b>Photo {i + 1}</b>
                  <span className={`tag ${v.state === "Fresh" ? "fresh" : "spoiled"}`}>{v.state}</span>
                  <small>{pct(v.spoiled_probability, 0)} risk</small>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="block">
        <h4>Top predictions</h4>
        <ul className="bars">
          {f.top.map((t) => (
            <li key={t.label}>
              <div className="bar-head">
                <span>{emojiFor(t.variety)} {t.variety} · <em className={t.state === "Fresh" ? "fresh" : "spoiled"}>{t.state}</em></span>
                <b>{pct(t.probability)}</b>
              </div>
              <div className="bar-track">
                <span className={t.state === "Fresh" ? "fresh" : "spoiled"} style={{ width: pct(t.probability) }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="block">
        <h4>What each model thinks</h4>
        <div className="models">
          <ModelCard icon={Cpu} name="Fusion" sub="Final answer" m={d.fusion} highlight />
          <ModelCard icon={Camera} name="Camera" sub="ConvNeXt-Tiny" m={d.camera} />
          <ModelCard icon={Thermometer} name="Thermal" sub="ResNet-18" m={d.ir} />
          <ModelCard icon={Wind} name="Gas" sub="MLP · weak signal" m={d.gas} />
        </div>
      </section>

      <p className="timing"><Timer size={14} /> Analysed in {d.inference_ms} ms</p>
    </div>
  );
}
