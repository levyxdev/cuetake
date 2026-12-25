#import "SimulatorBridge.h"
#import <dlfcn.h>
#import <objc/runtime.h>

/** The private methods called, of whichever class. */
@protocol Private
+ (id)sharedServiceContextForDeveloperDir:(NSString *)directory error:(NSError **)error;
- (id)defaultDeviceSetWithError:(NSError **)error;
- (NSArray *)devices;
- (NSUUID *)UDID;
- (id)deviceType;
- (CGSize)mainScreenSize;
- (id)io;
- (BOOL)setHardwareKeyboardEnabled:(BOOL)enabled keyboardType:(unsigned char)type error:(NSError **)error;
- (NSArray *)ioPorts;
- (id)descriptor;
- (IOSurface *)framebufferSurface;
- (void)registerCallbackWithUUID:(NSUUID *)uuid ioSurfacesChangeCallback:(void (^)(IOSurface *, IOSurface *))callback;
- (void)registerCallbackWithUUID:(NSUUID *)uuid damageRectanglesCallback:(void (^)(NSArray *))callback;
- (id)initWithDevice:(id)device error:(NSError **)error;
- (void)sendWithMessage:(void *)message freeWhenDone:(BOOL)free completionQueue:(dispatch_queue_t)queue completion:(void (^)(NSError *))completion;
+ (id)sharedInstance;
- (void)setBridgeTokenDelegate:(id)delegate;
- (void)setSupportsDelegateTokens:(BOOL)supports;
- (void)setAccessibilityEnabled:(BOOL)enabled;
- (id)frontmostApplicationWithDisplayId:(unsigned)display bridgeDelegateToken:(NSString *)token;
- (id)macPlatformElementFromTranslation:(id)translation;
- (id)translation;
- (void)setBridgeDelegateToken:(NSString *)token;
- (unsigned long long)objectID;
- (pid_t)pid;
- (void)sendAccessibilityRequestAsync:(id)request completionQueue:(dispatch_queue_t)queue completionHandler:(void (^)(id))handler;
@end

typedef void *(*TouchMessage)(CGPoint *, CGPoint *, uint32_t, NSUInteger, CGSize, NSUInteger);
typedef void *(*KeyMessage)(uint32_t, uint32_t);
/** What the touch message calls the main screen's digitizer. */
static const uint32_t kMainScreen = 0x32;
/** How long the device may take to answer one Accessibility request. */
static const int64_t kAnswerNanoseconds = 3 * NSEC_PER_SEC;

static NSError *refusal(NSString *message) { return [NSError errorWithDomain:@"SimulatorBridge" code:1 userInfo:@{NSLocalizedDescriptionKey: message}]; }

@implementation SimulatorBridge {
  id<Private> _device, _descriptor, _input, _translator;
  dispatch_queue_t _queue;
  TouchMessage _touch;
  KeyMessage _key;
  NSString *_token;
  IOSurface *_screen;
}

- (nullable instancetype)initWithUDID:(NSString *)udid developer:(NSString *)developer error:(NSError **)error {
  if (!(self = [super init])) return nil;
  NSString *lacks = @"This Xcode drives its Simulator in a way CueTake does not know; CueTake needs Xcode 27";
  NSString *contents = developer.stringByDeletingLastPathComponent;
  dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW);
  void *kit = dlopen([contents stringByAppendingPathComponent:@"SharedFrameworks/SimulatorKit.framework/SimulatorKit"].fileSystemRepresentation, RTLD_NOW);
  dlopen("/System/Library/PrivateFrameworks/AccessibilityPlatformTranslation.framework/AccessibilityPlatformTranslation", RTLD_NOW);
  Class context = objc_getClass("SimServiceContext"), input = objc_getClass("_TtC12SimulatorKit24SimDeviceLegacyHIDClient"), translator = objc_getClass("AXPTranslator");
  _touch = kit ? (TouchMessage)dlsym(kit, "IndigoHIDMessageForMouseNSEvent") : NULL;
  _key = kit ? (KeyMessage)dlsym(kit, "IndigoHIDMessageForKeyboardArbitrary") : NULL;
  if (!context || !input || !translator || !_touch || !_key) { if (error) *error = refusal(lacks); return nil; }
  @try {
    id<Private> set = [[(id)context sharedServiceContextForDeveloperDir:developer error:error] defaultDeviceSetWithError:error];
    if (!set) return nil;
    for (id<Private> device in set.devices) if ([device.UDID.UUIDString isEqualToString:udid]) _device = device;
    if (!_device) { if (error) *error = refusal([NSString stringWithFormat:@"The Simulator has no device %@", udid]); return nil; }
    // A device has other screens, such as CarPlay's: its own has the size of its type.
    CGSize size = [[_device deviceType] mainScreenSize];
    for (id<Private> port in [[_device io] ioPorts]) {
      if (![(id)port respondsToSelector:@selector(descriptor)]) continue;
      id<Private> descriptor = [port descriptor];
      if (![(id)descriptor respondsToSelector:@selector(framebufferSurface)]) continue;
      IOSurface *surface = [descriptor framebufferSurface];
      if (surface && surface.width == size.width && surface.height == size.height) { _descriptor = descriptor; _screen = surface; break; }
    }
    if (!_descriptor) { if (error) *error = refusal(@"The Simulator's device shows no screen; it may not have booted"); return nil; }
    if (_screen.pixelFormat != 'BGRA') { if (error) *error = refusal(@"The Simulator's screen comes in a pixel format CueTake does not read"); return nil; }
    _queue = dispatch_queue_create("cuetake.simulator", DISPATCH_QUEUE_SERIAL);
    _input = [(id<Private>)[input alloc] initWithDevice:_device error:error];
    if (!_input) return nil;
    // Without a hardware keyboard, the device shows its own on the screen, and still takes keys.
    if (![_device setHardwareKeyboardEnabled:NO keyboardType:0 error:error]) return nil;
    _token = NSUUID.UUID.UUIDString;
    _translator = [(id)translator sharedInstance];
    [_translator setBridgeTokenDelegate:self];
    [_translator setSupportsDelegateTokens:YES];
    [_translator setAccessibilityEnabled:YES];
  } @catch (NSException *exception) {
    if (error) *error = refusal([NSString stringWithFormat:@"%@ (%@)", lacks, exception.reason]);
    return nil;
  }
  return self;
}

- (IOSurface *)screen { @synchronized (self) { return _screen; } }

- (void)onChange:(void (^)(void))handler {
  __weak SimulatorBridge *weak = self;
  [_descriptor registerCallbackWithUUID:NSUUID.UUID ioSurfacesChangeCallback:^(IOSurface *surface, IOSurface *masked) {
    SimulatorBridge *bridge = weak;
    if (bridge && surface) @synchronized (bridge) { bridge->_screen = surface; }
    handler();
  }];
  [_descriptor registerCallbackWithUUID:NSUUID.UUID damageRectanglesCallback:^(NSArray *rectangles) { handler(); }];
}

- (void)send:(void *)message { [_input sendWithMessage:message freeWhenDone:YES completionQueue:_queue completion:^(NSError *error) {}]; }

- (BOOL)touch:(TouchPhase)phase at:(CGPoint)point size:(CGSize)size {
  void *message = _touch(&point, NULL, kMainScreen, phase, size, 0);
  if (message) [self send:message];
  return message != NULL;
}

- (void)key:(uint32_t)usage down:(BOOL)down { [self send:_key(usage, down ? 1 : 2)]; }

#pragma mark Accessibility

/** Marks an element as this device's, so what it is asked goes to the device. */
- (nullable NSAccessibilityElement *)ours:(id)element {
  if (![element respondsToSelector:@selector(translation)]) return nil;
  [[(id<Private>)element translation] setBridgeDelegateToken:_token];
  return element;
}

- (nullable NSAccessibilityElement *)frontApp {
  id<Private> translation = [_translator frontmostApplicationWithDisplayId:0 bridgeDelegateToken:_token];
  if (!translation) return nil;
  [translation setBridgeDelegateToken:_token];
  return [self ours:[_translator macPlatformElementFromTranslation:translation]];
}

- (NSArray<NSAccessibilityElement *> *)childrenOf:(NSAccessibilityElement *)element {
  NSMutableArray *children = [NSMutableArray new];
  for (id child in element.accessibilityChildren) { id one = [self ours:child]; if (one) [children addObject:one]; }
  return children;
}

- (pid_t)processOf:(NSAccessibilityElement *)element { return [[(id<Private>)element translation] pid]; }

- (NSString *)identityOf:(NSAccessibilityElement *)element {
  id<Private> translation = [(id<Private>)element translation];
  return [NSString stringWithFormat:@"%d:%llu", [translation pid], [translation objectID]];
}

// What the translator asks its delegate: how to reach the device, and where its screen lies, which is where it says.

- (id (^)(id))accessibilityTranslationDelegateBridgeCallbackWithToken:(NSString *)token {
  id<Private> device = _device;
  return ^id(id request) {
    __block id answer = nil;
    dispatch_semaphore_t answered = dispatch_semaphore_create(0);
    [device sendAccessibilityRequestAsync:request completionQueue:dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0) completionHandler:^(id response) {
      answer = response;
      dispatch_semaphore_signal(answered);
    }];
    dispatch_semaphore_wait(answered, dispatch_time(DISPATCH_TIME_NOW, kAnswerNanoseconds));
    return answer;
  };
}

- (CGRect)accessibilityTranslationConvertPlatformFrameToSystem:(CGRect)frame withToken:(NSString *)token { return frame; }

- (nullable id)accessibilityTranslationRootParentWithToken:(NSString *)token { return nil; }

@end
