import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
// The application does not enable the React Compiler. Keep its newly added optimization
// diagnostics visible while preserving the existing hydration and browser-only effects.
export default [...nextVitals,...nextTypescript,{
 files:['src/app/challenges/challenge-view.tsx','src/app/review/page.tsx','src/components/account.tsx','src/components/guest-warning.tsx','src/components/player.tsx','src/components/playground.tsx','src/components/ui.tsx'],
 rules:{'react-hooks/set-state-in-effect':'warn','react-hooks/purity':'warn'}
}];
