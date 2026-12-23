import { CspProbe } from './dev/CspProbe';

export default function App(props: { violations: string[]; listeners: Set<() => void> }) {
  return <CspProbe {...props} />;
}
