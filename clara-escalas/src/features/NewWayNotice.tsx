import { useState } from "react";
import { ArrowRight, Sparkles, X } from "lucide-react";

const HIDDEN = "clara.newway.hidden";
function wasHidden() {
  try {
    return localStorage.getItem(HIDDEN) === "1";
  } catch {
    return false;
  }
}

/**
 * For schedules from before 2.15: the same answers now give exactly the people
 * each day asks for. It only invites to look; the saved schedule stays as it is.
 */
export default function NewWayNotice({ onOpen }: { onOpen: () => void }) {
  const [hidden, setHidden] = useState(wasHidden);
  if (hidden) return null;
  return (
    <section
      className="new-way aura"
      aria-label="Novo jeito de montar a escala"
    >
      <span className="new-way-icon" aria-hidden="true">
        <Sparkles size={20} />
      </span>
      <div>
        <strong>
          Agora cada dia pode ter exatamente a gente que você pedir
        </strong>
        <p>
          Confira as respostas da sua equipe e veja como a escala ficaria. Nada
          muda antes de você salvar.
        </p>
      </div>
      <button type="button" className="button primary" onClick={onOpen}>
        Ver como ficaria <ArrowRight size={16} />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Dispensar aviso"
        onClick={() => {
          try {
            localStorage.setItem(HIDDEN, "1");
          } catch {
            // Without storage the notice only stays hidden until a reload.
          }
          setHidden(true);
        }}
      >
        <X size={16} />
      </button>
    </section>
  );
}
