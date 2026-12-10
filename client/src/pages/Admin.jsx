import { useEffect, useState } from "react";
import { api } from "../api";

function Table({ rows }) {
  if (!rows.length) return <p className="muted pad">No rows.</p>;
  const cols = Object.keys(rows[0]);
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c}>{r[c] === null ? "—" : String(r[c])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Admin() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("users");
  const [error, setError] = useState("");

  useEffect(() => { api.admin().then(setData).catch((e) => setError(e.message)); }, []);

  return (
    <div className="page">
      <div className="pane-head"><h2>Admin tables</h2></div>
      {error && <div className="alert">{error}</div>}
      {!data && !error && <p className="muted pad">Loading…</p>}
      {data && (
        <>
          <div className="segmented">
            {Object.keys(data).map((t) => (
              <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t} ({data[t].length})</button>
            ))}
          </div>
          <section className="card"><Table rows={data[tab]} /></section>
        </>
      )}
    </div>
  );
}
