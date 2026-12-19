import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../context";
import { useStream } from "../stream";
import Avatar from "./Avatar";
import Icon from "./Icon";
import { Composer, Viewer } from "./StatusParts";

// Status row at the top of the Posts page, like Instagram stories:
// "Your story" first, then the people you follow, new ones first.
export default function StoriesBar() {
  const { user } = useAuth();
  const { subscribe } = useStream();
  const [data, setData] = useState({ mine: [], others: [] });
  const [composer, setComposer] = useState(false);
  const [viewer, setViewer] = useState(null); // { kind: "mine" } | { kind: "other", index, list }

  const load = useCallback(() => {
    api.statuses().then((d) => { setData(d); window.dispatchEvent(new Event("gc-badges")); }).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => subscribe((ev) => { if (ev.type === "status") load(); }), [subscribe, load]);

  const hasMine = data.mine.length > 0;

  const openMine = () => setViewer({ kind: "mine" });
  const openOther = (index, list) => setViewer({ kind: "other", index, list });
  const closeViewer = () => { setViewer(null); load(); };
  // when one person's status ends, play the next person's (the list is fixed when opened)
  const nextAfter = (list, index) => (index + 1 < list.length ? openOther(index + 1, list) : closeViewer());

  let current = null;
  if (viewer && viewer.kind === "mine") {
    current = (
      <Viewer key="mine" group={{ user, items: data.mine.map((x) => ({ ...x })) }} startIndex={0} own
        onClose={closeViewer} onEnd={() => (data.others.length ? openOther(0, data.others) : closeViewer())} onChanged={load} />
    );
  } else if (viewer) {
    const g = viewer.list[viewer.index];
    const fresh = data.others.find((x) => x.user.id === g.user.id) || g;
    const first = fresh.items.findIndex((x) => !x.viewed);
    current = (
      <Viewer key={g.user.id} group={{ user: fresh.user, items: [...fresh.items] }} startIndex={first === -1 ? 0 : first}
        onClose={closeViewer} onEnd={() => nextAfter(viewer.list, viewer.index)} onChanged={load} />
    );
  }

  return (
    <>
      <div className="stories" aria-label="Status updates">
        <div className="story-item">
          <div className="me-avatar">
            <Avatar user={user} size={62} ring={hasMine ? "mine" : undefined} onClick={hasMine ? openMine : () => setComposer(true)} />
            <button className="add-badge" onClick={() => setComposer(true)} aria-label="Add status"><Icon name="plus" size={14} /></button>
          </div>
          <span className="story-name">Your status</span>
        </div>
        {data.others.map((g, idx) => (
          <button key={g.user.id} type="button" className={`story-item ${g.allViewed ? "viewed" : ""}`} onClick={() => openOther(idx, data.others)}>
            <Avatar user={g.user} size={62} ring={g.allViewed ? "seen" : "new"} />
            <span className="story-name">{g.user.firstname || g.user.name}</span>
          </button>
        ))}
      </div>
      {data.others.length === 0 && <p className="stories-note">You see the status of the people you follow. Updates disappear after 24 hours.</p>}
      {composer && <Composer onClose={() => setComposer(false)} onPosted={() => { setComposer(false); load(); }} />}
      {current}
    </>
  );
}
