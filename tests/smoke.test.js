const assert = require('assert');
const harness = require('./harness');
module.exports = {
  name: 'smoke',
  cases: [
    ['sandbox loads and exposes G', () => {
      const { X } = harness.load();
      assert.ok(X && X.G, '__X.G missing — harness export line broken');
      assert.strictEqual(X.G.state, 'title');
      assert.ok(Array.isArray(X.LEVELS) && X.LEVELS.length === 7);
    }],
  ],
};
