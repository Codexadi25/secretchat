import React from "react";
import { Gamepad2, LockKeyhole, MessageCircle, Plus } from "lucide-react";
import StoriesBar from "./StoriesBar";
import TicTacToe from "./TicTacToeTab";

const cartoons = ["Doraemon", "Nobita", "Shinchan", "Pikachu", "Chhota Bheem", "Motu", "Patlu", "Tom", "Jerry", "Oggy", "Scooby", "Popeye", "Goku", "Naruto"];

export default function Home({ rooms, onCreate, onJoin, onOpen, onGame, setNotice }) {
  return (
    <>
      <StoriesBar setNotice={setNotice} />
      <TicTacToe />
      <div className="content-grid" style={{ marginTop: "24px" }}>
        <section className="hero-card">
          <div className="hero-copy">
            <span className="eyebrow">A LITTLE SPACE FOR TWO</span>
            <h1>Keep it<br /><em>between you.</em></h1>
            <p>Private conversations, encrypted before they leave your device.</p>
            <div className="actions">
              <button className="primary" onClick={onCreate}><Plus size={17} /> Create private chat</button>
              <button className="secondary" onClick={onJoin}>Join a chat</button>
            </div>
          </div>
          <div className="hero-orb"><div className="orb-inner"><LockKeyhole size={38} /></div></div>
        </section>
        <section className="panel recent-panel">
          <div className="section-head"><div><span className="eyebrow">YOUR CONNECTIONS</span><h3>Recent chats</h3></div><span className="count">{rooms.length}</span></div>
          {rooms.length ? rooms.map((r, i) => (
            <button className="room-row" key={r.roomId} onClick={() => onOpen(r)}>
              <div className="avatar">{(r.peer?.displayName || r.peer?.username || cartoons[i % cartoons.length])[0]}</div>
              <div className="room-info">
                <b>{r.peer ? (r.peer.displayName || r.peer.username) : `@${r.handle || r.roomId.slice(0, 8)}`}</b>
                <small>{r.peer ? `@${r.peer.username}` : "Private room"}</small>
              </div>
              <span className="recent-count">{r.messageCount > 0 ? r.messageCount : ""}</span>
            </button>
          )) : (
            <div className="empty-state"><MessageCircle size={28} /><p>No recent messages yet.</p><small>Create a room and invite someone you trust.</small></div>
          )}
        </section>
        <section className="game-banner" onClick={onGame}>
          <div><span className="eyebrow">TAKE A BREAK</span><h3>A quick game?</h3><p>Challenge yourself to Tic-Tac-Toe.</p></div>
          <Gamepad2 size={42} />
        </section>
      </div>
    </>
  );
}
