// Sign with v1+v2+v3 using apk_sign_ts and a persistent JKS keystore (same key every release).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = process.env.TOOLS || '/tmp/apkt';
const { ApkSigner, SigningKey, convertToPEM } = require(T + '/node_modules/apk_sign_ts');
const [src, dst, ks] = process.argv.slice(2);
if (!existsSync(ks)) execSync(`keytool -genkeypair -keystore ${ks} -storetype JKS -storepass tideline -keypass tideline -alias tideline -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Tideline, O=Dan, C=AU"`, { stdio: 'ignore' });
const { privateKey, certificate } = await convertToPEM(new Uint8Array(readFileSync(ks)), 'tideline', 'jks');
const signer = new ApkSigner({ signingKey: SigningKey.fromPEM(privateKey, certificate) });
const { signedApk } = await signer.sign(new Uint8Array(readFileSync(src)));
writeFileSync(dst, signedApk);
console.log('signed', dst);
