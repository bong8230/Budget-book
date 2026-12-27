"use client";

import { timeInputs, timeInputLabels, type TimeInput } from "@/lib/time-input";

import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import { designLabels, designs, themeBackgrounds, themeLabels, themes, type Design, type Theme } from "@/lib/theme";
import { saveDesign, saveTheme, saveTimeInput } from "./theme-action";

const systemPreview = `linear-gradient(120deg, ${themeBackgrounds.light} 50%, ${themeBackgrounds.dark} 50%)`;

export function ThemePicker({ current }: { current: Theme }) {
  return (
    <PreferenceGroup
      title="화면 테마"
      name="theme"
      current={current}
      options={themes}
      save={saveTheme}
      renderOption={(theme) => (
        <>
          <span
            aria-hidden="true"
            className="size-6 shrink-0 rounded-full border border-line"
            style={{ background: theme === "system" ? systemPreview : themeBackgrounds[theme] }}
          />
          {themeLabels[theme]}
        </>
      )}
    />
  );
}

export function TimeInputPicker({ current }: { current: TimeInput }) {
  return <PreferenceGroup title="시간 입력 방식" name="time-input" current={current} options={timeInputs}
    save={saveTimeInput} renderOption={(value) => timeInputLabels[value]} />;
}

export function DesignPicker({ current }: { current: Design }) {
  return (
    <PreferenceGroup
      title="화면 디자인"
      name="design"
      current={current}
      options={designs}
      save={saveDesign}
      renderOption={(design) => (
        <>
          <span aria-hidden="true" data-design={design} className="design-preview">
            <span />
            <span />
            <span />
          </span>
          {designLabels[design]}
        </>
      )}
    />
  );
}

type PreferenceProps<T extends string> = {
  title: string;
  name: string;
  current: T;
  options: readonly T[];
  save: (value: T) => Promise<void>;
  renderOption: (value: T) => ReactNode;
};

function PreferenceGroup<T extends string>({ title, name, current, options, save, renderOption }: PreferenceProps<T>) {
  const [selected, setSelected] = useOptimistic(current);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function selectOption(value: T) {
    setFailed(false);
    startTransition(async () => {
      setSelected(value);
      try {
        await save(value);
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <div>
      <div role="radiogroup" aria-label={title} aria-busy={pending} className="grid grid-cols-2 gap-2">
        {options.map((value) => (
          <label
            key={value}
            className="flex min-h-12 cursor-pointer flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm has-checked:border-accent has-checked:bg-accent/5 has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            {renderOption(value)}
            <input
              type="radio"
              name={name}
              value={value}
              checked={selected === value}
              onChange={() => selectOption(value)}
              className="ml-auto size-4 shrink-0 accent-accent"
            />
          </label>
        ))}
      </div>
      {failed && <p role="alert" className="mt-2 text-sm text-expense">저장하지 못했어요. 다시 선택해주세요.</p>}
    </div>
  );
}
