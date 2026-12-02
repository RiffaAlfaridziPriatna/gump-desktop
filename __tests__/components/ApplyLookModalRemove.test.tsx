import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { act } from 'react-test-renderer';
import { getByLabel, press, render } from '../helpers/render';
import { ApplyLookModal } from '../../src/components/modals/ApplyLookModal';
import { focusDesktopNode } from '../../src/components/modals/focusDesktopNode';
import { removeAlbumPreset } from '../../src/lib/look/removeAlbumPreset';
import { reportError } from '../../src/lib/observability/reportError';

jest.mock('../../src/lib/look/importAlbumPreset', () => ({
  importAlbumPreset: jest.fn(),
}));
jest.mock('../../src/lib/look/removeAlbumPreset', () => ({
  removeAlbumPreset: jest.fn(),
}));
jest.mock('../../src/lib/observability/reportError', () => ({
  reportError: jest.fn(),
}));
jest.mock('../../src/components/modals/focusDesktopNode', () => ({
  focusDesktopNode: jest.fn(),
}));
jest.mock('../../src/components/look/LookPreviewImage', () => ({
  LookPreviewImage: () => null,
}));
jest.mock('../../src/components/look/ContainedLookImage', () => ({
  ContainedLookImage: () => null,
}));
jest.mock('../../src/lib/storage/localStorage', () => ({
  isUsableThumbnailUri: (uri?: string) => Boolean(uri),
  isUsableDetailUri: () => false,
}));

const mockRemove = removeAlbumPreset as jest.Mock;
const photo = {
  file: { thumbnailUri: 'file:///thumb.jpg', uri: 'file:///m.jpg' },
} as never;
const moody = { revision: 'r1', name: 'Moody Film' };
const REMOVE_LABEL = 'Remove custom preset';
const FAILED = "Couldn't remove the preset. It's still on this album.";

type Props = React.ComponentProps<typeof ApplyLookModal>;
type Renderer = ReturnType<typeof render>['renderer'];

function mount(overrides: Partial<Props> = {}) {
  const props: Props = {
    visible: true,
    albumId: 'album-1',
    albumName: 'Summer Wedding',
    customLook: moody,
    previewPhoto: photo,
    currentLookId: 'cleanNatural',
    onUseLook: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
  const view = render(<ApplyLookModal {...props} />);
  layoutRow(view.renderer);
  return { ...view, props };
}

function layoutRow(renderer: Renderer) {
  const row = renderer.root.findAll(
    node => node.props.testID === 'look-picker-row-1',
  )[0];
  if (!row) {
    throw new Error('tile row missing');
  }
  act(() => {
    row.props.onLayout({ nativeEvent: { layout: { height: 150 } } });
  });
}

function hasRemoveButton(renderer: Renderer) {
  return renderer.root.findAll(
    node => node.props.accessibilityLabel === REMOVE_LABEL,
  ).length > 0;
}

async function pressRemove(renderer: Renderer) {
  await act(async () => {
    getByLabel(renderer, REMOVE_LABEL).props.onPress();
  });
}

function texts(renderer: Renderer) {
  return renderer.root.findAllByType(Text).map(node => node.props.children);
}

describe('ApplyLookModal preset removal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRemove.mockResolvedValue(moody);
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
  });

  it('shows the remove button only when the album has a custom preset', () => {
    expect(hasRemoveButton(mount().renderer)).toBe(true);
    expect(hasRemoveButton(mount({ customLook: null }).renderer)).toBe(false);
  });

  it('removes the preset for this album and selects Original', async () => {
    const { renderer, props } = mount();
    press(getByLabel(renderer, 'Moody Film'));
    await pressRemove(renderer);
    expect(mockRemove).toHaveBeenCalledWith('album-1', 'file:///m.jpg');
    expect(getByLabel(renderer, 'Original').props.accessibilityState).toEqual({
      selected: true,
    });
    press(getByLabel(renderer, 'Use this look'));
    expect(props.onUseLook).toHaveBeenCalledWith('original');
  });

  it('moves focus to Original and announces the removal', async () => {
    const { renderer } = mount();
    (focusDesktopNode as jest.Mock).mockClear();
    await pressRemove(renderer);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Custom preset removed, original selected',
    );
    expect(focusDesktopNode).toHaveBeenCalled();
    expect((focusDesktopNode as jest.Mock).mock.calls.at(-1)?.[0]).not.toBeNull();
  });

  it('keeps the selection, reports and shows the banner when removal fails', async () => {
    const error = new Error('sqlite');
    mockRemove.mockRejectedValue(error);
    const { renderer, props } = mount();
    press(getByLabel(renderer, 'Film Mood'));
    await pressRemove(renderer);
    expect(reportError).toHaveBeenCalledWith(error, {
      step: 'removeAlbumPreset',
    });
    expect(texts(renderer)).toContain(FAILED);
    expect(getByLabel(renderer, 'Film Mood').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalledWith(
      'Custom preset removed, original selected',
    );
    expect(props.onUseLook).not.toHaveBeenCalled();
  });

  it('hides the button once the stored preset is gone', async () => {
    const { renderer, rerender, props } = mount();
    await pressRemove(renderer);
    rerender(<ApplyLookModal {...props} customLook={null} />);
    expect(hasRemoveButton(renderer)).toBe(false);
  });
});
