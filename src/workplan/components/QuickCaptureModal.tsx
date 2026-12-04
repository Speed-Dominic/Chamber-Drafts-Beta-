import React, { useState } from 'react';
import { Lightbulb, Plus, Zap } from 'lucide-react';
import {
  ChamberButton,
  ChamberInput,
  ChamberSelect,
  ChamberTextarea,
  ModalShell,
} from '../../components/ui/ChamberPrimitives';
import type { WorkItem, WorkItemPriority, WorkItemType } from '../types';
import {
  WORKPLAN_ITEM_TYPES,
  WORKPLAN_PRIORITIES,
  createBlankWorkItem,
  createId,
} from '../utils';

interface QuickCaptureModalProps {
  open: boolean;
  defaultOwner?: string;
  onClose: () => void;
  onSaveItem: (item: WorkItem) => void;
}

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  open,
  defaultOwner = 'Self',
  onClose,
  onSaveItem,
}) => {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [type, setType] = useState<WorkItemType>('Idea');
  const [priority, setPriority] = useState<WorkItemPriority>('Medium');
  const [dueDate, setDueDate] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTitle = title.trim();
    if (!cleanedTitle) return;

    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const newItem = createBlankWorkItem({
      title: cleanedTitle,
      type,
      status: type === 'Idea' ? 'Idea' : type === 'Research Topic' ? 'Under Study' : 'Idea',
      priority,
      owner: defaultOwner || 'Self',
      dueDate,
      tags,
      notes: note.trim(),
      thoughts: note.trim()
        ? [
            {
              id: createId('th'),
              createdAt: new Date().toISOString(),
              author: defaultOwner || 'Chamber Capture',
              body: note.trim(),
            },
          ]
        : [],
    });

    onSaveItem(newItem);
    setTitle('');
    setNote('');
    setType('Idea');
    setPriority('Medium');
    setDueDate('');
    setTagsRaw('');
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Quick Capture — Chamber Workplan"
      subtitle="Jot down a case idea, precedent thought, or urgent filing in under 10 seconds"
      maxWidthClass="max-w-lg"
      footer={
        <>
          <ChamberButton variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </ChamberButton>
          <ChamberButton
            variant="gold"
            size="sm"
            type="submit"
            form="quick-capture-workplan-form"
            disabled={!title.trim()}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Save to Idea Stage</span>
          </ChamberButton>
        </>
      }
    >
      <form id="quick-capture-workplan-form" onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
            Title <span className="text-red-500">*</span>
          </label>
          <ChamberInput
            autoFocus
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Sec. 528 BNSS ground on civil dispute · or Fresh Writ on demolition"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
            Quick Thought / Reasoning Line
          </label>
          <ChamberTextarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="One-line proposition, client name, limitation alert, or statutory angle..."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
              Type
            </label>
            <ChamberSelect
              selectSize="sm"
              value={type}
              onChange={(e) => setType(e.target.value as WorkItemType)}
            >
              {WORKPLAN_ITEM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t === 'Fresh Case' ? 'Fresh Case (to file)' : t}
                </option>
              ))}
            </ChamberSelect>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
              Priority
            </label>
            <ChamberSelect
              selectSize="sm"
              value={priority}
              onChange={(e) => setPriority(e.target.value as WorkItemPriority)}
            >
              {WORKPLAN_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </ChamberSelect>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
              Target Date
            </label>
            <ChamberInput
              inputSize="sm"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
            Tags (comma-separated, optional)
          </label>
          <ChamberInput
            inputSize="sm"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="Writ Art. 226, Urgent Stay, Bail"
          />
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-[#71717A] pt-1">
          <Lightbulb className="w-3.5 h-3.5 text-[#C59B43] dark:text-[#60A5FA] shrink-0" />
          <span>Stored locally in Chamber Workplan IndexedDB; refine full timeline &amp; checklists anytime.</span>
        </div>
      </form>
    </ModalShell>
  );
};

interface QuickCaptureFabProps {
  onClick: () => void;
}

export const QuickCaptureFab: React.FC<QuickCaptureFabProps> = ({ onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Quick Capture Idea to Chamber Workplan"
      aria-label="Quick Capture Idea to Chamber Workplan"
      className="print:hidden fixed bottom-5 right-5 z-40 h-12 px-4 rounded-full bg-[#0A1628] hover:bg-[#132644] dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] text-white border border-[#C59B43]/50 dark:border-[#60A5FA]/40 shadow-[0_10px_28px_-6px_rgba(10,22,40,0.45)] dark:shadow-[0_10px_28px_-6px_rgba(22,119,255,0.55)] inline-flex items-center gap-2 text-xs font-semibold transition-transform hover:scale-[1.03] active:scale-[0.97]"
    >
      <Plus className="w-4 h-4 text-amber-200 dark:text-white" />
      <span className="hidden sm:inline">Quick Idea</span>
    </button>
  );
};
