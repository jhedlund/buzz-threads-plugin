// The host's React, bound in apply(). Classic JSX compiles to
// React.createElement, so every .tsx file imports this live binding; a
// plugin may not import react itself.
import type * as ReactTypes from "react";

export let React: typeof ReactTypes;
export function bindReact(react: typeof ReactTypes) {
  React = react;
}
