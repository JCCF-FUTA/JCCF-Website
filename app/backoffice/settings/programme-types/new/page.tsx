import NewDocPage from '../../../[type]/new/page';

export default function NewProgrammeTypePage() {
  return NewDocPage({ params: Promise.resolve({ type: 'programme-types' }) });
}
