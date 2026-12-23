import { useRef, useState } from 'react';

// Tabs that follow the usual keyboard rules: arrow keys move, Tab goes into the content.
export default function Tabs({ tabs }) {
  const [active, setActive] = useState(tabs[0].id);
  const list = useRef(null);

  function onKeyDown(event) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const index = tabs.findIndex((tab) => tab.id === active);
    const next = (index + step + tabs.length) % tabs.length;
    setActive(tabs[next].id);
    list.current.children[next].focus();
  }

  const current = tabs.find((tab) => tab.id === active);
  return (
    <section className="panel">
      <div className="tabs" role="tablist" aria-label="Match details" ref={list} onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={tab.id === active}
            aria-controls="tab-content"
            tabIndex={tab.id === active ? 0 : -1}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="tab-content" aria-labelledby={`tab-${active}`} tabIndex={0}>
        {current.content}
      </div>
    </section>
  );
}
