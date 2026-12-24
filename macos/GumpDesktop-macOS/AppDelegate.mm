#import "AppDelegate.h"
#import "GumpUpdateController.h"

#import <CoreText/CoreText.h>
#import <React/RCTBundleURLProvider.h>
#import <ReactAppDependencyProvider/RCTAppDependencyProvider.h>

static NSString *const kGumpMainWindowTitle = @"GUMP - Cull Your Photos";

static void RegisterCustomFonts(void)
{
  NSMutableSet<NSURL *> *fontURLs = [NSMutableSet set];
  NSBundle *bundle = [NSBundle mainBundle];

  for (NSString *fontName in @[
         @"DMSerifDisplay-Regular",
         @"RedHatDisplay-Regular",
         @"RedHatDisplay-Medium",
         @"RedHatDisplay-Bold",
         @"RedHatDisplay-SemiBold",
         @"Inter-SemiBold",
       ]) {
    NSString *fontPath = [bundle pathForResource:fontName ofType:@"ttf"];
    if (fontPath != nil) {
      [fontURLs addObject:[NSURL fileURLWithPath:fontPath]];
    } else {
      NSLog(@"[Fonts] Missing font file: %@.ttf", fontName);
    }
  }

  for (NSURL *fontURL in [bundle URLsForResourcesWithExtension:@"ttf" subdirectory:@"Fonts"]) {
    [fontURLs addObject:fontURL];
  }

  for (NSURL *fontURL in [bundle URLsForResourcesWithExtension:@"ttf" subdirectory:nil]) {
    [fontURLs addObject:fontURL];
  }

  for (NSURL *fontURL in fontURLs) {
    CFErrorRef error = NULL;
    if (!CTFontManagerRegisterFontsForURL(
            (__bridge CFURLRef)fontURL, kCTFontManagerScopeProcess, &error)) {
      if (error != NULL) {
        NSLog(@"[Fonts] Failed to register %@: %@", fontURL.lastPathComponent, (__bridge NSError *)error);
        CFRelease(error);
      }
    } else {
      NSLog(@"[Fonts] Registered %@", fontURL.lastPathComponent);
    }
  }
}

@implementation AppDelegate

+ (void)load
{
  RegisterCustomFonts();
}

- (void)configureMainWindow
{
  static BOOL didApplyInitialFrame = NO;

  NSWindow *window = [[NSApplication sharedApplication] mainWindow];
  if (!window) {
    return;
  }

  // Desktop: enforce a minimum size relative to the current screen's usable area.
  static const CGFloat kMinSizeRatio = 0.75;
  NSScreen *screen = window.screen ?: [NSScreen mainScreen];
  if (screen) {
    NSRect visible = [screen visibleFrame];
    CGFloat minW = floor(visible.size.width * kMinSizeRatio);
    CGFloat minH = floor(visible.size.height * kMinSizeRatio);
    if (minW > 0 && minH > 0) {
      [window setMinSize:NSMakeSize(minW, minH)];

      // Apply an initial default frame only once. Otherwise we'd override the user's resize
      // whenever the app loses/regains focus (e.g. applicationDidBecomeActive).
      if (!didApplyInitialFrame) {
        didApplyInitialFrame = YES;
        [window setFrame:NSMakeRect(visible.origin.x, visible.origin.y, visible.size.width, visible.size.height)
                 display:YES];
      }
    }
  }

  [window setTitle:kGumpMainWindowTitle];
  [window setReleasedWhenClosed:NO];
  [window setExcludedFromWindowsMenu:YES];
  [window setAppearance:[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]];
}

- (void)configureWindowMenu
{
  NSMenu *windowMenu = NSApp.windowsMenu;
  if (windowMenu == nil) {
    for (NSMenuItem *item in NSApp.mainMenu.itemArray) {
      if ([item.title isEqualToString:@"Window"]) {
        windowMenu = item.submenu;
        break;
      }
    }
  }
  if (windowMenu == nil) {
    return;
  }
  for (NSMenuItem *item in windowMenu.itemArray) {
    if (item.action == @selector(showMainWindow:)) {
      return;
    }
  }

  NSMenuItem *showMainWindowItem =
      [[NSMenuItem alloc] initWithTitle:kGumpMainWindowTitle
                                 action:@selector(showMainWindow:)
                          keyEquivalent:@""];
  showMainWindowItem.target = self;
  [windowMenu addItem:[NSMenuItem separatorItem]];
  [windowMenu addItem:showMainWindowItem];
}

- (void)showMainWindow:(id)sender
{
  NSWindow *window = self.window;
  if (window == nil) {
    return;
  }
  if (window.isMiniaturized) {
    [window deminiaturize:nil];
  }
  [window makeKeyAndOrderFront:nil];
  [NSApp activate];
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender
                    hasVisibleWindows:(BOOL)hasVisibleWindows
{
  if (!hasVisibleWindows) {
    [self showMainWindow:nil];
  }
  return YES;
}

- (void)applicationDidFinishLaunching:(NSNotification *)notification
{
  RegisterCustomFonts();

  self.moduleName = @"GumpDesktop";
  self.initialProps = @{};
  self.dependencyProvider = [RCTAppDependencyProvider new];

  [super applicationDidFinishLaunching:notification];

  // Sparkle + app-menu update items (prod builds only).
  [GumpUpdateController bootstrap];
  [self configureWindowMenu];

  dispatch_async(dispatch_get_main_queue(), ^{
    [self configureMainWindow];
  });
}

- (void)applicationDidBecomeActive:(NSNotification *)notification
{
  [self configureMainWindow];
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

/// This method controls whether the `concurrentRoot`feature of React18 is turned on or off.
///
/// @see: https://reactjs.org/blog/2022/03/29/react-v18.html
/// @note: This requires to be rendering on Fabric (i.e. on the New Architecture).
/// @return: `true` if the `concurrentRoot` feature is enabled. Otherwise, it returns `false`.
- (BOOL)concurrentRootEnabled
{
#ifdef RN_FABRIC_ENABLED
  return true;
#else
  return false;
#endif
}

@end
