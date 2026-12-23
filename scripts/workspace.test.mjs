import { basename } from 'node:path';

import { publishedPackages } from './workspace.mjs';

// npm rejects a package with provenance from another repository, and a new
// scoped package that doesn't say it is public. Both show only on `main`.
it.each(publishedPackages())('$name can be published', ({ dir, manifest }) => {
  expect(manifest).toMatchObject({
    repository: {
      url: 'git+https://github.com/tenphi/tasty.git',
      directory: `packages/${basename(dir)}`,
    },
    publishConfig: { access: 'public', provenance: true },
  });
});
