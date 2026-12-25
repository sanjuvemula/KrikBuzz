import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

const NEAR_BOTTOM_PX = 80;

export default function ChatPanel({ live, user, askToLogIn }) {
  const { match, chat, addMessage } = live;
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useRef(null);
  const input = useRef(null);
  const followNewest = useRef(true);

  // Follow new messages, unless the fan has scrolled up to read older ones.
  useEffect(() => {
    if (followNewest.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [chat, error]);

  function onScroll({ currentTarget: box }) {
    followNewest.current = box.scrollHeight - box.scrollTop - box.clientHeight < NEAR_BOTTOM_PX;
  }

  async function send(event) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { message } = await api(`/matches/${match.id}/chat`, { method: 'POST', body: { text } });
      followNewest.current = true;
      addMessage(message);
      setText('');
    } catch (problem) {
      setError(problem.message); // the text stays, so it can be changed and sent again
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  return (
    <div className="chat">
      <div className="messages" role="log" aria-label="Fan chat" tabIndex={0} ref={list} onScroll={onScroll}>
        <ol>
          {!chat && <li className="soft">Loading the chat…</li>}
          {chat?.length === 0 && <li className="soft">No messages today. Say something about the last ball.</li>}
          {chat?.map((message) => (
            <li key={message.id} className={message.userId === user?.id ? 'mine' : undefined}>
              <p className="who">
                {message.userId === user?.id ? 'You' : message.name}
                <time dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                </time>
              </p>
              <p>{message.text}</p>
            </li>
          ))}
        </ol>
      </div>
      {user ? (
        <form className="write" onSubmit={send}>
          {error && <p className="form-error" role="alert">{error}</p>}
          <label htmlFor="chat-text" className="visually-hidden">Your message</label>
          <input
            id="chat-text" ref={input} value={text} maxLength={280} autoComplete="off" placeholder="Write a message"
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" disabled={busy || !text.trim()}>Send</button>
        </form>
      ) : (
        <div className="write"><button type="button" onClick={askToLogIn}>Log in to chat</button></div>
      )}
    </div>
  );
}
