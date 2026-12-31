// An app can do this next to the option. With `sideEffects: false` in its
// manifest, this import alone would leave the config out of the browser.
import './tasty-setup';

export { Card } from './card';
