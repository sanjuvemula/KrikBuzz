import { useRef, useState } from 'react';
import { api } from '../lib/api.js';

const IDEAS = ['Who is the top scorer?', 'What is the target?', 'Who has the most wickets?', 'What happened in the last over?', 'How many sixes?'];
const SpeechRecognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;

export default function AskPanel({ matchId }) {
  const [asked, setAsked] = useState([]); // newest first
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const nextId = useRef(1);
  const recogniser = useRef(null);

  async function ask(question, sayIt = false) {
    if (!question.trim()) return;
    const id = nextId.current;
    nextId.current += 1;
    setText('');
    setAsked((old) => [{ id, question, answer: null }, ...old].slice(0, 20));
    let answer;
    try {
      ({ answer } = await api(`/matches/${matchId}/ask`, { method: 'POST', body: { question } }));
    } catch (error) {
      answer = error.message;
    }
    setAsked((old) => old.map((one) => (one.id === id ? { ...one, answer } : one)));
    if (sayIt && window.speechSynthesis) {
      const speech = new SpeechSynthesisUtterance(answer);
      speech.lang = 'en-IN';
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(speech);
    }
  }

  // Asked by voice, answered by voice.
  function listen() {
    if (listening) return recogniser.current.stop();
    window.speechSynthesis?.cancel();
    setVoiceError('');
    const recognition = new SpeechRecognition();
    recogniser.current = recognition;
    recognition.lang = 'en-IN';
    recognition.onresult = (event) => ask(event.results[0][0].transcript, true);
    recognition.onerror = ({ error }) => setVoiceError({
      'not-allowed': 'The microphone is blocked. Allow it in your browser’s site settings.',
      'no-speech': 'Didn’t hear anything. Try again a little closer to the phone.',
    }[error] ?? 'Voice isn’t working right now. You can type your question.');
    recognition.onend = () => setListening(false);
    recognition.start();
    return setListening(true);
  }

  return (
    <div className="stack">
      <section>
        <h3>Ask the match</h3>
        <p className="soft">Ask in any language. Every number comes from the balls bowled in this match.</p>
        <form className="write" onSubmit={(event) => { event.preventDefault(); ask(text); }}>
          <label htmlFor="ask-text" className="visually-hidden">Your question</label>
          <input
            id="ask-text" value={text} maxLength={200} autoComplete="off" placeholder="Who is the top scorer?"
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" disabled={!text.trim()}>Ask</button>
          {SpeechRecognition && (
            <button type="button" className={listening ? 'gold' : 'outline'} aria-pressed={listening} onClick={listen}>
              {listening ? 'Listening…' : 'Speak'}
            </button>
          )}
        </form>
        {voiceError && <p className="form-error" role="alert">{voiceError}</p>}
        <div className="ideas" role="group" aria-label="Questions to try">
          {IDEAS.map((idea) => <button key={idea} type="button" className="outline" onClick={() => ask(idea)}>{idea}</button>)}
        </div>
      </section>
      <ol className="answers" aria-live="polite" aria-label="Answers">
        {asked.map(({ id, question, answer }) => (
          <li key={id}>
            <p className="question">{question}</p>
            <p>{answer ?? 'Checking the scorebook…'}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
