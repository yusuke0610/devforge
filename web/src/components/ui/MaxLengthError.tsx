import { validateMaxLength, type TextLimit } from "../../validation/textLimits";
import shared from "../../styles/shared.module.css";

type Props = {
  /** 文字数の上限（`TEXT_LIMITS` の項目） */
  limit: TextLimit;
  /** 入力欄の値 */
  value: string;
};

/**
 * 文字数が上限を超えている間、入力欄のすぐ下に理由を出す。
 * フォーム上部のエラーはモーダルの裏に隠れるため、入力欄ごとに置く。
 */
export function MaxLengthError({ limit, value }: Props) {
  const message = validateMaxLength(limit, value);
  if (!message) return null;
  return (
    // label の中にも置くため、p ではなく span にする。
    <span className={shared.error} style={{ display: "block", fontSize: "0.85rem" }}>
      {message}
    </span>
  );
}
