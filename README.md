# A Little Corner

GitHub Pages serves the lock screen and an encrypted bundle. The browser unlocks the bundle after the visitor enters the shared password. The password is not stored in the repository or saved by the site's JavaScript. Reload the page to lock it again.

The files served before unlock are the lock screen, its script and the encrypted bundle. The previously hosted background track remains a separate static asset. The original plaintext files were once public and may still be visible in old commits or copies.

## Update the protected site

Use a new temporary source folder outside the Git checkout. Supply the shared password on stdin to both commands using a secret prompt or environment variable. Keep the password and the restored files out of Git.

1. Open the bundle with `node tools/seal-corner.mjs open <temporary-source-directory> corner.lock.json`.
2. Edit the restored files and run `node --test <temporary-source-directory>/tests/corner.test.cjs`.
3. Seal the changes with `node tools/seal-corner.mjs seal <temporary-source-directory> corner.lock.json`.
4. Commit the updated encrypted bundle. You can use the same password for future updates.

The shared password is the only thing needed to decrypt the bundle, so use a strong passphrase for sensitive content. There is no server-side rate limit on password guesses.
