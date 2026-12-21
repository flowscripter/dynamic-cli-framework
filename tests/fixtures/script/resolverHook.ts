// Run in a child process by installDirResolver.test.ts, because a runtime onResolve hook stays
// registered for the whole process and bun test runs every test file in one process.
// Usage: bun resolverHook.ts <node_modules path> <package name>
import { registerInstallDirResolver } from "../../../src/service/script/installDirResolver.ts";

const [nodeModules, specifier] = process.argv.slice(2);
registerInstallDirResolver(nodeModules!);
const mod = (await import(specifier!)) as { default: { label: string } };
console.log(mod.default.label);
