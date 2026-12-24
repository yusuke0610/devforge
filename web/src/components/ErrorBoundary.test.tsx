import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ErrorBoundary from "./ErrorBoundary";
import { logger } from "../utils/logger";

function Broken(): never {
  throw new Error("描画に失敗");
}

const shownErrorId = () => screen.getByText(/^エラーID:/).textContent?.replace("エラーID: ", "");

describe("ErrorBoundary", () => {
  beforeEach(() => {
    // React 自身が出すエラーログでテスト結果を埋めない
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("問い合わせのときに照合できるよう、画面と同じエラー ID をログに残す", () => {
    const logged = vi.spyOn(logger, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    const errorId = shownErrorId();
    expect(errorId).toBeTruthy();
    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged.mock.calls[0][0]).toContain(errorId);
  });

  it("描画し直しても、エラー ID は変わらない", () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const tree = (
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>
    );
    const { rerender } = render(tree);
    const first = shownErrorId();

    rerender(
      <ErrorBoundary>
        <p>別の内容</p>
      </ErrorBoundary>,
    );

    expect(shownErrorId()).toBe(first);
  });

  it("失敗していなければ、中身をそのまま表示する", () => {
    render(
      <ErrorBoundary>
        <p>本文</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText("本文")).toBeInTheDocument();
  });
});
