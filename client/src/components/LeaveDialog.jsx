// Asks a guest before logging out, because a guest account cannot be opened again.
export default function LeaveDialog({ ref, onLeave }) {
  return (
    <dialog ref={ref} aria-labelledby="leave-title">
      <h2 id="leave-title">Log out?</h2>
      <p>You joined with only a name, so you can’t get back into this account. Your points stay on the leaderboard, but you will start again from zero.</p>
      <div className="choices">
        <button type="button" onClick={() => ref.current.close()}>Stay</button>
        <button type="button" className="outline" onClick={onLeave}>Log out</button>
      </div>
    </dialog>
  );
}
