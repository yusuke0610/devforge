import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";

import styles from "./Combobox.module.css";

type ComboboxProps = {
  value: string;
  /** 1 文字入力するたび、または候補を選んだときに呼ぶ */
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
  /** 内部 input への ref（バリデーション失敗時のフォーカス用） */
  inputRef?: Ref<HTMLInputElement>;
  /** バリデーション失敗フィールドとして強調するか（aria-invalid を付与） */
  invalid?: boolean;
};

/**
 * 入力候補つきのテキスト欄。候補に無い文字もそのまま入力できる。
 *
 * 入力中の文字は自分では持たず、すべて親に渡す。フォーカスが外れたときにまとめて渡すと、
 * 入力した直後に保存したり閉じたりしたとき、その入力が失われる。
 */
export function Combobox({
  value,
  onChange,
  options,
  placeholder,
  inputRef,
  invalid,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const listRef = useRef<HTMLUListElement>(null);

  const filtered = options.filter((opt) => opt.toLowerCase().includes(value.toLowerCase()));

  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
  };

  const select = (option: string) => {
    onChange(option);
    close();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((prev) => (prev < filtered.length - 1 ? prev + 1 : prev));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((prev) => (prev > 0 ? prev - 1 : prev));
        break;
      case "Enter":
        e.preventDefault();
        if (open && activeIndex >= 0 && activeIndex < filtered.length) {
          select(filtered[activeIndex]);
        }
        break;
      case "Escape":
        // 候補が見えている間は、外側のモーダルまで一緒に閉じない
        if (open && filtered.length > 0) e.stopPropagation();
        close();
        break;
    }
  };

  useEffect(() => {
    if (activeIndex >= 0 && listRef.current) {
      const item = listRef.current.children[activeIndex] as HTMLElement | undefined;
      item?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  return (
    <div className={styles.container}>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={close}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
      />
      {open && filtered.length > 0 && (
        <ul
          className={styles.dropdown}
          ref={listRef}
          role="listbox"
          // 入力欄のフォーカスを保ち、候補を選ぶ前やスクロール中に一覧が閉じるのを防ぐ
          onMouseDown={(e) => e.preventDefault()}
        >
          {filtered.map((opt, i) => (
            <li
              key={opt}
              className={`${styles.option} ${i === activeIndex ? styles.active : ""}`}
              onMouseDown={() => select(opt)}
              role="option"
              aria-selected={i === activeIndex}
            >
              {opt}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
