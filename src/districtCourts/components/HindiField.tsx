import React, { useEffect, useRef, useState } from 'react';

interface BaseProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  onFocusField?: (el: HTMLInputElement | HTMLTextAreaElement) => void;
}

interface HindiInputProps extends BaseProps {
  multiline?: false;
}

interface HindiTextareaProps extends BaseProps {
  multiline: true;
  rows?: number;
}

type HindiFieldProps = HindiInputProps | HindiTextareaProps;

/**
 * Composition-safe controlled Hindi Unicode field.
 * Designed specifically for OS-level keyboards such as "Sanskrut phonetic KaPaGa":
 * - Never intercepts, remaps, or transliterates keystrokes.
 * - Defers parent state sync while IME composition is active so conjuncts
 *   (क्ष, त्र, ज्ञ, श्र), halant, nukta, chandrabindu, anusvara, and ZWJ/ZWNJ
 *   never drop or cause cursor jumps.
 * - Sets lang="hi" and disables browser spellcheck/autocorrect/autocapitalize.
 */
export const HindiField: React.FC<HindiFieldProps> = (props) => {
  const {
    value,
    onChange,
    placeholder,
    className = '',
    id,
    disabled,
    onFocusField,
    multiline,
  } = props;

  const isComposingRef = useRef(false);
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    if (!isComposingRef.current && value !== localValue) {
      setLocalValue(value);
    }
  }, [value, localValue]);

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = (
    e: React.CompositionEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    isComposingRef.current = false;
    const finalVal = e.currentTarget.value;
    setLocalValue(finalVal);
    if (finalVal !== value) {
      onChange(finalVal);
    }
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const nextVal = e.target.value;
    setLocalValue(nextVal);
    if (!isComposingRef.current) {
      onChange(nextVal);
    }
  };

  const sharedClasses = `district-hindi-font transition-[border-color,box-shadow] duration-200 focus:outline-none focus:border-[#7DD3FC] focus:shadow-[0_0_0_3px_rgba(125,211,252,0.22)] ${className}`.trim();

  if (multiline) {
    return (
      <textarea
        id={id}
        lang="hi"
        dir="ltr"
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        rows={props.rows ?? 3}
        disabled={disabled}
        value={localValue}
        placeholder={placeholder}
        onFocus={(e) => onFocusField?.(e.currentTarget)}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onChange={handleChange}
        className={sharedClasses}
      />
    );
  }

  return (
    <input
      id={id}
      type="text"
      lang="hi"
      dir="ltr"
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      autoComplete="off"
      disabled={disabled}
      value={localValue}
      placeholder={placeholder}
      onFocus={(e) => onFocusField?.(e.currentTarget)}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onChange={handleChange}
      className={sharedClasses}
    />
  );
};
