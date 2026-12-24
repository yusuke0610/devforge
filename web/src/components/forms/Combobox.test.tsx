import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { Combobox } from "./Combobox";
import { ModalShell } from "../ui/ModalShell";

const OPTIONS = ["TypeScript", "JavaScript", "Python"];

/** 実際の呼び出し元と同じく、値を親が持つ形で描画する */
function Host({ initial = "", onChange }: { initial?: string; onChange?: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <Combobox
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      options={OPTIONS}
    />
  );
}

const optionNames = () => screen.queryAllByRole("option").map((o) => o.textContent);

describe("Combobox", () => {
  beforeAll(() => {
    // jsdom は scrollIntoView を実装していない
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("候補に無い文字も、入力した時点で親へ渡す（直後に保存しても失われない）", () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Zig" } });

    expect(onChange).toHaveBeenLastCalledWith("Zig");
  });

  it("入力中にアンマウントされても、入力した内容は親に渡っている", () => {
    const onChange = vi.fn();
    const { unmount } = render(<Host onChange={onChange} />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Zig" } });
    fireEvent.blur(input);

    unmount();

    expect(onChange).toHaveBeenLastCalledWith("Zig");
  });

  it("入力した文字を含む候補だけを、大文字・小文字を区別せずに出す", () => {
    render(<Host />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "script" } });

    expect(optionNames()).toEqual(["TypeScript", "JavaScript"]);
  });

  it("候補を押すと、その値を渡して候補を閉じる", () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    fireEvent.focus(screen.getByRole("combobox"));

    fireEvent.mouseDown(screen.getByRole("option", { name: "Python" }));

    expect(onChange).toHaveBeenLastCalledWith("Python");
    expect(screen.getByRole("combobox")).toHaveValue("Python");
    expect(optionNames()).toEqual([]);
  });

  it("候補の上でマウスを押しても、入力欄のフォーカスを奪わない", () => {
    render(<Host />);
    fireEvent.focus(screen.getByRole("combobox"));

    // fireEvent は preventDefault されると false を返す
    expect(fireEvent.mouseDown(screen.getByRole("listbox"))).toBe(false);
  });

  it("矢印キーで候補を選び、Enter で確定する", () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChange).toHaveBeenLastCalledWith("JavaScript");
  });

  it("フォーカスが外れると候補を閉じる", () => {
    render(<Host />);
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    expect(optionNames()).toEqual(OPTIONS);

    fireEvent.blur(input);

    expect(optionNames()).toEqual([]);
  });

  it("モーダルの中では、Escape は候補だけを閉じ、候補が閉じていればモーダルを閉じる", () => {
    const onClose = vi.fn();
    render(
      <ModalShell title="編集" onClose={onClose}>
        <Host />
      </ModalShell>,
    );
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(optionNames()).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
