import NewDocPage from '../../../[type]/new/page';

export default function NewUnitPage() {
  return NewDocPage({ params: Promise.resolve({ type: 'units' }) });
}
