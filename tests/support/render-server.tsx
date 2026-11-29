import React, { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { render, type RenderResult } from "@testing-library/react";

/**
 * Renders a Next.js server component tree in jsdom. React's client renderer (which
 * `@testing-library/react` uses) cannot resolve an `async` function component — it suspends on the
 * returned promise and never resumes — so this walker resolves every async component itself before
 * handing the fully-synchronous tree to `render`.
 *
 * Only `async` function components are awaited; client components (which use hooks) are cloned
 * untouched with their children resolved.
 */
function isAsyncComponent(value: unknown): value is (props: unknown) => Promise<ReactNode> {
  return typeof value === "function" && (value as { constructor?: { name?: string } }).constructor?.name === "AsyncFunction";
}

async function resolveAsync(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) {
    const resolved = await Promise.all(node.map((child) => resolveAsync(child)));

    return resolved.every((child, index) => child === node[index]) ? node : resolved;
  }

  if (!isValidElement(node)) {
    return node;
  }

  const element = node as ReactElement<{ children?: ReactNode }>;

  if (isAsyncComponent(element.type)) {
    return resolveAsync(await element.type(element.props));
  }

  if (element.props && "children" in element.props) {
    const resolvedChildren = await resolveAsync(element.props.children);

    return resolvedChildren === element.props.children
      ? element
      : cloneElement(element, undefined, resolvedChildren);
  }

  return element;
}

/** Renders the resolved element a server component (or page) returns, through `render`. */
export async function renderServer(page: ReactNode | Promise<ReactNode>): Promise<RenderResult> {
  return render((await resolveAsync(await page)) as ReactElement);
}
