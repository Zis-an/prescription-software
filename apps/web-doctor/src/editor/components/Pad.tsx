import { observer } from "mobx-react-lite";
import { useMemo } from "react";
import { BANGLA_FONTS_URL } from "../../print-profiles/defaults";
import { needsBanglaFonts, padCss } from "../padStyle";
import { useEditor } from "../store/context";
import { ProfileListCard, profileLists } from "./ProfileListCard";
import { SectionCard } from "./SectionCard";
import { usePadProfile } from "./usePadProfile";

/**
 * The pad: one or two columns of sections, from the doctor's screen layout.
 * The doctor's own list sections (from the default print profile) follow the
 * core sections of the column they print in. Text and spacing follow that
 * profile too (padStyle.ts).
 */
export const Pad = observer(function Pad({ chamberId }: { chamberId?: string | null }) {
  const { doc, ui } = useEditor();
  const columns = ui.columns((k) => doc.count(k) > 0);
  const profile = usePadProfile(chamberId);
  const lists = useMemo(() => profileLists(profile), [profile]);
  const css = useMemo(() => padCss(profile), [profile]);
  return (
    <div className={`rxe-pad cols-${columns.length}`}>
      {/* On its own: a slow or missing connection must not hold back the pad's style. */}
      {needsBanglaFonts(css) && <style>{`@import url("${BANGLA_FONTS_URL}");`}</style>}
      <style>{css}</style>
      {columns.map((keys, i) => (
        <div key={i} className="rxe-col">
          {keys.map((k) => (
            <SectionCard key={k} sectionKey={k} />
          ))}
          {lists
            .filter((l) => columns.length === 1 || l.column === i)
            .map((l) => (
              <ProfileListCard key={l.id} list={l} />
            ))}
        </div>
      ))}
    </div>
  );
});
