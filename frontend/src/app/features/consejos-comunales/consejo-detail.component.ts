import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ConsejosService } from '../../core/services/consejos.service';
import { ConsejoComunal } from '../../core/models/usuario.model';

@Component({
  selector: 'app-consejo-detail',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './consejo-detail.component.html'
})
export class ConsejoDetailComponent implements OnInit {
  private svc   = inject(ConsejosService);
  private route = inject(ActivatedRoute);

  consejo = signal<ConsejoComunal | null>(null);
  loading = signal(true);

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.svc.getById(+id).subscribe({
      next: (r) => { this.consejo.set(r.data); this.loading.set(false); },
      error: ()  => this.loading.set(false),
    });
  }
}

