// Copyright (C) 2026 Doan Tran Anh Tuan. License: GPL-3.0-only, see LICENSE.
// Run swift native-note/icons.swift from the repository root on macOS.
// 32-unit monochrome artboard. Menu icons take the foreground tint at runtime.
import AppKit
let names = ["fill","scrape","erase","undo","dock","done","arrow","chevron","sheet"]
for name in names {
    for host in [false,true] {
        if host && !["sheet","fill","scrape","erase"].contains(name) {continue}
        if !host && name == "sheet" {continue}
        let size = host ? 64 : 96
        let rep = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:size,pixelsHigh:size,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        let c = NSGraphicsContext(bitmapImageRep:rep)!.cgContext
        let scale = CGFloat(size)/32
        c.translateBy(x:0,y:CGFloat(size))
        c.scaleBy(x:scale,y:-scale)
        let invert = host && name != "sheet"
        let fg = CGColor(gray:invert ? 1:0,alpha:1)
        if host {
            c.setFillColor(CGColor(gray:invert ? 0:1,alpha:1))
            c.fill(CGRect(x:0,y:0,width:32,height:32))
            if invert {c.translateBy(x:2,y:2);c.scaleBy(x:0.875,y:0.875)}
        }
        c.setFillColor(fg);c.setStrokeColor(fg)
        c.setLineCap(.round);c.setLineJoin(.round);c.setLineWidth(2.25)
        func line(_ p:CGFloat...) {
            c.move(to:CGPoint(x:p[0],y:p[1]))
            for i in stride(from:2,to:p.count,by:2) {c.addLine(to:CGPoint(x:p[i],y:p[i+1]))}
            c.strokePath()
        }
        func dot(_ x:CGFloat,_ y:CGFloat,_ r:CGFloat) {
            c.fillEllipse(in:CGRect(x:x-r,y:y-r,width:r*2,height:r*2))
        }
        func curve(_ x:CGFloat,_ y:CGFloat,_ u:CGFloat,_ v:CGFloat,_ a:CGFloat,_ b:CGFloat) {
            c.addCurve(to:CGPoint(x:a,y:b),control1:CGPoint(x:x,y:y),control2:CGPoint(x:u,y:v))
        }
        func drop(_ x:CGFloat,_ y:CGFloat,_ r:CGFloat) {
            c.move(to:CGPoint(x:x,y:y))
            curve(x-r,y+r*1.6,x-r*1.6,y+r*3,x,y+r*3)
            curve(x+r*1.6,y+r*3,x+r,y+r*1.6,x,y)
            c.fillPath()
        }
        switch name {
        case "fill":
            line(3,14,13,4,24,15,14,25,3,14)
            line(5,3,13,12)
            c.move(to:CGPoint(x:3,y:14));c.addLine(to:CGPoint(x:23,y:14));c.addLine(to:CGPoint(x:14,y:24));c.fillPath()
            drop(26,16,3)
            for i in 0..<6 {dot(CGFloat(4+i*5),29,1.45)}
            dot(6.5,24.5,1.45)
        case "scrape":
            // Snap-off knife with a short exposed blade, grazing a dotted screen.
            line(3,25,9,16,24,2,29,7,15,21,3,25)
            line(9,16,15,21)
            line(14,12,19,17)
            line(18,8,23,13)
            for i in 0..<6 {dot(CGFloat(4+i*5),29,1.55)}
            dot(21.5,24,1.5);dot(26.5,24,1.5);dot(29,19,1.35)
        case "erase":
            c.setLineDash(phase:0,lengths:[3.2,4.0])
            c.addEllipse(in:CGRect(x:2,y:3,width:26,height:21));c.strokePath()
            c.setLineDash(phase:0,lengths:[])
            c.clear(CGRect(x:12,y:12,width:20,height:20))
            if host {c.setFillColor(CGColor(gray:0,alpha:1));c.fill(CGRect(x:12,y:12,width:20,height:20));c.setFillColor(fg)}
            line(12,23,23,12,30,19,20,29,18,29,12,23)
            line(16,19,23,26)
            line(18,29,30,29)
        case "undo":
            c.setLineWidth(2.7)
            line(11,5,3,13,11,21)
            c.move(to:CGPoint(x:4,y:13));curve(19,13,28,10,28,26);c.strokePath()
        case "dock":
            line(16,4,16,22);line(9,15,16,22,23,15);line(5,28,27,28)
        case "done":
            c.setLineWidth(3.1);line(4,17,12,25,28,7)
        case "arrow":line(3,16,29,16);line(19,6,29,16,19,26)
        case "chevron":c.setLineWidth(3.7);line(5,11,16,22,27,11)
        default:
            line(4,2,21,2,29,10,29,30,4,30,4,2);line(21,2,21,10,29,10)
            for j in 0...3 {for i in 0...3 where j>0 || i<2 {
                dot(CGFloat(8+i*6),CGFloat(7+j*6),2.15-CGFloat(j)*0.30)
            }}
        }
        let file = host ? "tone-"+name : name
        try rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:"native-note/icons/"+file+".png"))
    }
}
