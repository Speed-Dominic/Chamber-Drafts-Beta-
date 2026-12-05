import React, { useEffect, useRef, useState } from 'react';
import type { PettyLanguage } from '../types';

interface BaseProps {
  language: PettyLanguage;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  onFocusField?: (el: HTMLInputElement | HTMLTextAreaElement) => void;
}

interface SingleLineProps extends BaseProps {
  multiline?: false;
}

interface MultiLineProps extends BaseProps {
  multiline: true;
  rows?: number;
}

type PettyFieldProps = SingleLineProps | MultiLineProps;

/**
 * Language-aware, IME-composition-safe field component:
 * - Hindi: lang="hi", spellCheck=false, autoCorrect="off", compositionstart/end buffered
 *   for Sanskrut phonetic KaPaGa OS keyboard (zero keystroke interception, preserves conjuncts/halant/nukta/ZWJ/ZWNJ).
 * - English: lang="en", spellCheck=true, clean normal editing.
 */
export const PettyField: React.FC<PettyFieldProps> = (props) => {
  const {
    language,
    value,
    onChange,
    placeholder,
    className = '',
    id,
    disabled,
    onFocusField,
    multiline,
  } = props;

  const isHindi = language === 'hindi';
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

  const fontClass = isHindi ? 'petty-hindi-font' : '';
  const sharedClass = `${fontClass} transition-[border-color,box-shadow] duration-200 focus:outline-none focus:border-[#7DD3FC] focus:shadow-[0_0_0_3px_rgba(125,211,252,0.22)] ${className}`.trim();

  if (multiline) {
    return (
      <textarea
        id={id}
        lang={isHindi ? 'hi' : 'en'}
        dir="ltr"
        spellCheck={!isHindi}
        autoCorrect={isHindi ? 'off' : 'on'}
        autoCapitalize={isHindi ? 'off' : 'sentences'}
        autoComplete="off"
        rows={props.rows ?? 3}
        disabled={disabled}
        value={localValue}
        placeholder={placeholder}
        onFocus={(e) => onFocusField?.(e.currentTarget)}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        onChange={handleChange}
        className={sharedClass}
      />
    );
  }

  return (
    <input
      id={id}
      type="text"
      lang={isHindi ? 'hi' : 'en'}
      dir="ltr"
      spellCheck={!isHindi}
      autoCorrect={isHindi ? 'off' : 'on'}
      autoCapitalize={isHindi ? 'off' : 'sentences'}
      autoComplete="off"
      disabled={disabled}
      value={localValue}
      placeholder={placeholder}
      onFocus={(e) => onFocusField?.(e.currentTarget)}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onChange={handleChange}
      className={sharedClass}
    />
  );
};
