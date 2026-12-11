## Límite de deployments de Vercel (comprobar antes de cada push)

El plan Hobby permite **100 deployments cada 24 h, sumando todos los proyectos**. En diciembre de 2026 se superó porque cada push a `main` sincronizaba además 6 ramas `claude/*` y cada una generaba otro deploy (7 por commit).

Antes de hacer push, comprueba:

1. `vercel.json` sigue teniendo `"git": { "deploymentEnabled": { "claude/*": false } }`. No lo quites.
2. En Vercel → Settings → Git → Ignored Build Step sigue el comando `[ "$VERCEL_GIT_COMMIT_REF" = "main" ] && exit 1 || exit 0` (solo despliega `main`).
3. No subas ni sincronices ramas `claude/*` con `main` si no hace falta. Si un trabajo ya está en `main`, borra su rama remota: `git push origin --delete claude/<rama>`.
4. Agrupa cambios en menos commits/pushes a `main`: cada push a `main` = 1 deployment de producción.
5. Si un deploy sale `BLOCKED` en Vercel, es el límite diario: espera, no reintentes en bucle.
