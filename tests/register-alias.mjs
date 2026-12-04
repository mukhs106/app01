// Node equivalent of the browser import map in index.html: resolves the Base44 prototype's "@/lib/x" alias.
import { register } from "node:module";
register("./alias-hooks.mjs", import.meta.url);
