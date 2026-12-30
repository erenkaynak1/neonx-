// Keep deterministic replay and frame allocation away from Canvas.
import { simulateMatch } from '../../engine/match.mjs?v=22';
self.onmessage = ({data}) => self.postMessage(simulateMatch(data));
