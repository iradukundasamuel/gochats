import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import Avatar from "../components/Avatar";
import Icon from "../components/Icon";

function FollowButton({ person, onChange }) {
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    try {
      if (person.iFollow) await api.unfollow(person.id);
      else await api.follow(person.id);
      onChange();
      window.dispatchEvent(new Event("gc-badges"));
    } finally {
      setBusy(false);
    }
  }
  const label = person.iFollow ? "Following" : person.followsMe ? "Follow back" : "Follow";
  return (
    <button className={`btn btn-sm ${person.iFollow ? "btn-ghost" : "btn-primary"}`} onClick={toggle} disabled={busy}>
      {label}
    </button>
  );
}

function PersonRow({ p, onChange }) {
  return (
    <div className="person">
      <Avatar user={p} size={50} />
      <div className="grow person-main">
        <strong>{p.name}</strong>
        <small className="truncate">
          {p.iFollow && p.followsMe && <span className="tag">Friends</span>}
          {!p.iFollow && p.followsMe && <span className="tag">Follows you</span>}
          {p.about || `${p.followers} ${p.followers === 1 ? "follower" : "followers"}`}
        </small>
      </div>
      <Link to={`/app/chats/${p.id}`} className="icon-btn" aria-label={`Message ${p.firstname}`} title="Message"><Icon name="chat" size={19} /></Link>
      <FollowButton person={p} onChange={onChange} />
    </div>
  );
}

export default function People() {
  const [tab, setTab] = useState("discover");
  const [search, setSearch] = useState("");
  const [data, setData] = useState({ people: [], searching: false, stats: { followers: 0, following: 0, requests: 0 } });
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    api.people(tab, search.trim()).then((d) => { setData(d); setLoading(false); }).catch(() => setLoading(false));
  }, [tab, search]);

  useEffect(() => {
    const t = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const { stats } = data;
  const tabs = [["discover", "Find people"], ["followers", `Followers (${stats.followers})`], ["following", `Following (${stats.following})`]];
  const searching = search.trim().length > 0;
  const onFind = tab === "discover";

  return (
    <div className="page people-page">
      <div className="pane-head"><h2>People</h2></div>
      <div className="search wide">
        <Icon name="search" size={18} />
        <input placeholder="Search a name, email or phone number" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="segmented">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? "on" : ""} onClick={() => { setTab(id); setLoading(true); }}>{label}</button>
        ))}
      </div>
      <p className="people-note">Follow someone. When they follow you back, you can see each other's status.</p>

      {loading && <p className="muted pad">Loading…</p>}

      {!loading && onFind && !searching && data.people.length === 0 && (
        <div className="empty small">
          <div className="empty-icon"><Icon name="search" size={30} /></div>
          <h3>Search to find people</h3>
          <p>Type a name, or an exact email or phone number, to find someone to follow.</p>
        </div>
      )}
      {!loading && onFind && !searching && data.people.length > 0 && (
        <h4 className="section-label">These people follow you. Follow back ({stats.requests})</h4>
      )}
      {!loading && searching && data.people.length === 0 && (
        <p className="muted pad">No one found. Try another name, or an exact email or phone number.</p>
      )}
      {!loading && !onFind && !searching && data.people.length === 0 && (
        <p className="muted pad">{tab === "followers" ? "No followers yet." : "You are not following anyone yet."}</p>
      )}

      {data.people.length > 0 && (
        <div className="people-list">
          {data.people.map((p) => <PersonRow key={p.id} p={p} onChange={load} />)}
        </div>
      )}
    </div>
  );
}
