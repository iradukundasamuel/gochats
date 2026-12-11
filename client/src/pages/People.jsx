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

export default function People() {
  const [tab, setTab] = useState("discover");
  const [search, setSearch] = useState("");
  const [data, setData] = useState({ people: [], stats: { followers: 0, following: 0 } });
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    api.people(tab, search).then((d) => { setData(d); setLoading(false); }).catch(() => setLoading(false));
  }, [tab, search]);

  useEffect(() => {
    const t = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const tabs = [["discover", "Discover"], ["followers", `Followers (${data.stats.followers})`], ["following", `Following (${data.stats.following})`]];
  const empty = { discover: search.trim().length < 2 ? "Type a name or a full email address to find someone." : "No one found.", followers: "No followers yet.", following: "You are not following anyone yet." };

  return (
    <div className="page people-page">
      <div className="pane-head"><h2>People</h2></div>
      <div className="search wide">
        <Icon name="search" size={18} />
        <input placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="segmented">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? "on" : ""} onClick={() => { setTab(id); setLoading(true); }}>{label}</button>
        ))}
      </div>
      {loading && <p className="muted pad">Loading…</p>}
      {!loading && data.people.length === 0 && <p className="muted pad">{empty[tab]}</p>}
      <div className="people-list">
        {data.people.map((p) => (
          <div className="person" key={p.id}>
            <Avatar user={p} size={50} />
            <div className="grow person-main">
              <strong>{p.name}</strong>
              <small className="truncate">
                {p.followsMe && <span className="tag">Follows you</span>}
                {p.about || `${p.followers} ${p.followers === 1 ? "follower" : "followers"}`}
              </small>
            </div>
            {p.iFollow && <Link to={`/app/chats/${p.id}`} className="icon-btn" aria-label={`Message ${p.firstname}`} title="Message"><Icon name="chat" size={19} /></Link>}
            <FollowButton person={p} onChange={load} />
          </div>
        ))}
      </div>
    </div>
  );
}
